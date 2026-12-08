import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, realpath } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createVoiceService } from './voice.mjs';
import { createOpenAIVoiceService } from './openai-voice.mjs';
import { defaultVoiceSettingsFile, openVoiceSettings } from './voice-settings.mjs';
import { encodeSceneMp4, readWebm } from './scene-mp4.mjs';
import { encodeProjectMp3, readProjectPcm } from './audio-mp3.mjs';
import { createRender, renderStatus, appendScene, finishRender, cancelRender, downloadRender } from './render-jobs.mjs';

const port = Number(process.env.BIDEOCART_PORT ?? 17848);
const address = '127.0.0.1';
const origin = 'http://' + address + ':' + port;
const published = await realpath(resolve(process.argv[2] ?? 'dist/wwwroot')).catch(() => null);
if (!published || !await stat(resolve(published, 'index.html')).then(x => x.isFile()).catch(() => false)) {
  console.error('Publish Bideocart first and pass its wwwroot folder to the server.');
  process.exit(1);
}
const settings = await openVoiceSettings(process.env.BIDEOCART_VOICE_SETTINGS_FILE || defaultVoiceSettingsFile);
const voiceService = provider => provider === 'openai'
  ? createOpenAIVoiceService(settings.key('openai'))
  : createVoiceService(settings.key('elevenlabs'));
const types = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2' };
const sendJson = (res, status, body) => res.writeHead(status, { 'content-type':'application/json', 'cache-control':'no-store' }).end(JSON.stringify(body));
async function json(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw Object.assign(new Error('Use application/json.'), {status:415});
  const blocks = [];
  let size = 0;
  for await (const part of req) { size += part.length; if (size > 8192) throw Object.assign(new Error('Request is too large.'), {status:413}); blocks.push(part); }
  try { return JSON.parse(Buffer.concat(blocks).toString()); } catch { throw Object.assign(new Error('Invalid JSON.'), {status:400}); }
}
let generating = false;
let encoding = false;
createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.headers.host !== address + ':' + port) return sendJson(res,403,{error:'Use the local studio address.'});
  try {
    const pathname = new URL(req.url,origin).pathname;
    if (pathname.startsWith('/api/')) {
      if (req.headers.origin && req.headers.origin !== origin) return sendJson(res,403,{error:'Only the local studio can call this API.'});
      if (pathname === '/api/voice/status' && req.method === 'GET') return sendJson(res,200,settings.state());
      if (pathname === '/api/voice/catalog' && req.method === 'GET') {
        const site = req.headers['sec-fetch-site'];
        if (site && site !== 'same-origin' && site !== 'none')
          return sendJson(res,403,{error:'Only the local studio can load the voice catalogue.'});
        return sendJson(res,200,{voices:await voiceService('elevenlabs').listVoices()});
      }
      const job = /^\/api\/render\/jobs\/([a-f0-9-]{36})(?:\/(scene|finish|cancel|download)(?:\/(\d{1,2}))?)?$/.exec(pathname);
      if (job && req.method === 'GET') {
        if (job[2] === 'download') {
          const out=await downloadRender(job[1]);
          res.writeHead(200,{'content-type':'video/mp4','content-disposition':'attachment; filename="bideocart-film-9x16.mp4"','content-length':out.size,'cache-control':'no-store'});
          await pipeline(createReadStream(out.file),res); return;
        }
        if (!job[2]) return sendJson(res,200,renderStatus(job[1]));
      }
      if (req.method !== 'POST' || req.headers.origin !== origin) return sendJson(res,403,{error:'Use the local studio for voice requests.'});
      if (pathname === '/api/render/jobs') return sendJson(res,201,await createRender((await json(req)).scenes));
      if (job?.[2] === 'scene' && job[3] !== undefined) return sendJson(res,200,await appendScene(job[1],Number(job[3]),req));
      if (job?.[2] === 'finish' && job[3] === undefined) return sendJson(res,200,await finishRender(job[1]));
      if (job?.[2] === 'cancel' && job[3] === undefined) { await cancelRender(job[1]); return sendJson(res,200,{cancelled:true}); }
      if (pathname === '/api/render/project-mp3') {
        if (encoding) return sendJson(res,429,{error:'Another export is encoding.'});
        encoding = true;
        try {
          const mp3 = await encodeProjectMp3(await readProjectPcm(req));
          res.writeHead(200,{'content-type':'audio/mpeg','content-length':mp3.length,'cache-control':'no-store'}).end(mp3);
        } finally { encoding = false; }
        return;
      }
      if (pathname === '/api/render/scene-mp4') {
        if (encoding) return sendJson(res,429,{error:'Another scene is encoding.'});
        encoding = true;
        try {
          const mp4=await encodeSceneMp4(await readWebm(req));
          res.writeHead(200,{'content-type':'video/mp4','cache-control':'no-store'}).end(mp4);
        } finally { encoding = false; }
        return;
      }
      if (pathname === '/api/voice/settings') {
        const input = await json(req);
        if (input?.action !== 'save' && input?.action !== 'remove') return sendJson(res,400,{error:'Choose Save or Remove.'});
        return sendJson(res,200,await settings.update(input.provider,input.key,input.action === 'remove'));
      }
      if (pathname === '/api/voice/test' || pathname === '/api/voice/test/openai') {
        await voiceService(pathname.endsWith('/openai') ? 'openai' : 'elevenlabs').test();
        return sendJson(res,200,{connected:true});
      }
      if (pathname === '/api/voice/line') {
        if (generating) return sendJson(res,429,{error:'A line is already generating.'});
        generating = true;
        try {
          const input = await json(req);
          const provider = input?.provider ?? 'elevenlabs';
          if (provider !== 'elevenlabs' && provider !== 'openai') return sendJson(res,400,{error:'Unknown voice provider.'});
          const isOpenAI = provider === 'openai';
          const audio = await voiceService(provider).synthesize(input);
          res.writeHead(200,{'content-type':isOpenAI ? 'audio/wav' : 'audio/mpeg','cache-control':'no-store'}).end(audio);
        }
        finally { generating = false; }
        return;
      }
      return sendJson(res,404,{error:'Unknown voice operation.'});
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res,405,{error:'Method not allowed.'});
    const requested = resolve(published, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    const file = await realpath(requested).catch(() => null);
    if (!file?.startsWith(published + sep) || !await stat(file).then(x=>x.isFile()).catch(()=>false))
      return sendJson(res,404,{error:'Not found.'});
    const ct=types[extname(file)] ?? 'application/octet-stream';
    res.writeHead(200,{'content-type':ct});
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(file),res);
  } catch (e) {
    if (!res.headersSent) sendJson(res,e.status ?? 500,{error:e.status ? e.message : 'The local studio could not complete the request.'});
    else res.end();
  }
}).listen(port,address,()=>console.log('Bideocart Studio:',origin));
