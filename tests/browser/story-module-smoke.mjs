// Runs the published renderer in Chromium independently of a .NET host.
// Optional: PLAYWRIGHT_MODULE=/absolute/path/to/playwright CHROMIUM_PATH=/usr/bin/chromium
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = resolve(process.env.STORY_WEBROOT || resolve(dirname(fileURLToPath(import.meta.url)), '../../src/Bideocart.Web/wwwroot'));
const story = JSON.parse(await readFile(new URL('./story-fixture.json', import.meta.url)));
const output = resolve(process.env.STORY_EVIDENCE || 'test-results');
const {mkdir} = await import('node:fs/promises');
await mkdir(output, {recursive:true});
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/') {
    res.setHeader('Content-Type', 'text/html');
    return res.end('<!doctype html><title>Story renderer QA</title><div id="story-stage"></div>');
  }
  if (!pathname.startsWith('/js/') || !pathname.endsWith('.js')) {
    res.writeHead(404); return res.end();
  }
  try {
    res.setHeader('Content-Type', 'text/javascript');
    res.end(await readFile(join(root, pathname)));
  } catch {
    res.writeHead(404); res.end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined});
  const page = await browser.newPage({acceptDownloads:true});
  if (process.env.STORY_FORCE_WEBM) {
    await page.addInitScript(() => {
      const original = MediaRecorder.isTypeSupported.bind(MediaRecorder);
      MediaRecorder.isTypeSupported = mime => !mime.startsWith('video/mp4') && original(mime);
    });
  }
  const errors = [];
  page.on('pageerror', ({message}) => errors.push(message));
  await page.goto('http://127.0.0.1:' + server.address().port);
  const duration = await page.evaluate(async (story) => {
    window.studio = await import('/js/studio.js');
    window.storyHost = document.querySelector('#story-stage');
    return window.studio.mount(window.storyHost, JSON.stringify(story));
  }, story);
  assert.equal(duration, 3);
  const wrongSpeaker = structuredClone(story);
  wrongSpeaker.scenes[0].actors = wrongSpeaker.scenes[0].actors.filter(actor => actor.characterId !== 'guide');
  for (const [invalid, message] of [['{"scenes":', /Invalid JSON/], [JSON.stringify(wrongSpeaker), /must be on stage/]]) {
    await assert.rejects(page.evaluate((value) => window.studio.mount(window.storyHost, value), invalid), message);
    assert.equal(await page.locator('#story-stage').getAttribute('data-scene-id'), 'meet');
  }
  for (const [time, scene, speaker] of [[0.25,'meet','guide'],[1.25,'turn','traveler'],[2.25,'arrive','']]) {
    await page.evaluate((value) => window.studio.seek(window.storyHost, value), time);
    await page.waitForFunction(({scene,speaker}) => {
      const {sceneId,speakerId} = window.storyHost.dataset;
      return sceneId === scene && speakerId === speaker;
    }, {scene,speaker});
  }
  // Read actual rendered mouth pixels at the same timestamp, isolating dialogue
  // from body/camera movement. The listener must retain an identical mouth.
  const differences = await page.evaluate(async (story) => {
    const width = 38, height = 34;
    const sample = async () => {
      await window.studio.seek(window.storyHost, 0.25);
      const canvas = window.storyHost.querySelector('canvas');
      const ctx = canvas.getContext('2d');
      return [0.33,0.67].map(x => ctx.getImageData(
        Math.floor(x * canvas.width - width / 2),
        Math.floor(0.85 * canvas.height - (534 - 220) * .8 - height / 2),
        width, height
      ).data);
    };
    const withLine = await sample();
    const silent = structuredClone(story);
    silent.scenes[0].dialogue = [];
    await window.studio.mount(window.storyHost, JSON.stringify(silent));
    const withoutLine = await sample();
    await window.studio.mount(window.storyHost, JSON.stringify(story));
    return withLine.map((pixels, actor) => pixels.filter((value,i) => value !== withoutLine[actor][i]).length);
  }, story);
  assert.ok(differences[0] > 20, 'speaking mouth did not animate');
  assert.equal(differences[1], 0, 'non-speaker mouth also animated');
  await page.evaluate(() => window.studio.seek(window.storyHost, 0));
  await page.evaluate(() => window.studio.play(window.storyHost));
  await page.waitForFunction(() => window.storyHost.dataset.sceneId === 'turn', undefined, {timeout:3500});
  await page.evaluate(() => window.studio.pause(window.storyHost));
  // Allow one already drawing frame to finish, then verify no continuing animation.
  await new Promise(resolve => setTimeout(resolve, 120));
  const pausedPosition = await page.evaluate(() => window.studio.getPosition(window.storyHost));
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.equal(await page.evaluate(() => window.studio.getPosition(window.storyHost)), pausedPosition);
  await page.locator('#story-stage canvas').screenshot({path:join(output,'story-renderer.png')});
  const [download, result] = await Promise.all([
    page.waitForEvent('download', {timeout:25000}),
    page.evaluate(() => window.studio.exportVideo(window.storyHost))
  ]);
  const filename = download.suggestedFilename();
  if (process.env.STORY_FORCE_WEBM) assert.ok(filename.endsWith('.webm'));
  assert.match(filename, /\.(webm|mp4)$/i);
  assert.ok(/video\/(webm|mp4)/.test(result.mimeType));
  assert.equal(filename.toLowerCase().endsWith('.mp4'), result.mimeType.includes('mp4'));
  const videoPath = join(output, filename);
  await download.saveAs(videoPath);
  const {size} = await stat(videoPath);
  assert.equal(size, result.bytes);
  assert.ok(size > 1024, 'expected a real encoded video');
  const probe = JSON.parse(execFileSync(process.env.FFPROBE || 'ffprobe',[
    '-v','error','-show_streams','-show_format','-of','json',videoPath
  ], {encoding:'utf8'}));
  const video = probe.streams.find(s => s.codec_type === 'video');
  assert.ok(video, 'no decodable video stream');
  execFileSync(process.env.FFMPEG || 'ffmpeg', [
    '-loglevel','error','-xerror','-i',videoPath,'-map','0:v:0',
    '-fps_mode','passthrough','-enc_time_base','demux','-f','null','-'
  ]);
  const mediaDuration = Number(probe.format.duration);
  assert.ok(Number.isNaN(mediaDuration) || Math.abs(mediaDuration - duration) < 0.6);
  const packets = execFileSync(process.env.FFPROBE || 'ffprobe', [
    '-v','error','-select_streams','v:0','-show_entries','packet=dts','-of','csv=p=0',videoPath
  ], {encoding:'utf8'}).trim().split(String.fromCharCode(10)).map(Number);
  assert.ok(packets.length >= 24, 'expected at least 8 frames per second');
  assert.ok(packets.every((dts, index) => Number.isFinite(dts) && (index === 0 || dts >= packets[index - 1])),
    'encoded packet timestamps should not run backward');
  assert.equal(video.width,720);
  assert.equal(video.height,1280);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log(JSON.stringify({duration,filename,size,codec:video.codec_name,width:video.width,height:video.height,frames:packets.length,mouthChannelDiff:differences,encodedDuration:Number.isFinite(mediaDuration)?mediaDuration:null,audioStreams:probe.streams.filter(x=>x.codec_type==='audio').length}));
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
