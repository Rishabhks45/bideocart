import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin=process.env.BIDEOCART_EXPORT_TEST_ORIGIN ?? 'http://127.0.0.1:17848';
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const base=origin+'/api/render/jobs';
const dir=await mkdtemp(join(tmpdir(),'bideocart-render-smoke-'));
let id;
async function call(path, body, contentType) {
    const result=await fetch(base+path,{
        method:'POST',headers:{origin,...(contentType?{'content-type':contentType}:{})},body,
        signal:AbortSignal.timeout(100_000),
    });
    assert.ok(result.ok, result.ok ? '' : await result.text());
    return result.json();
}
try {
    const fixture=join(dir,'41s.webm');
    execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=black:s=180x320:r=10:d=41',
      '-f','lavfi','-i','sine=frequency=220:sample_rate=48000:duration=41',
      '-c:v','libvpx','-threads','2','-b:v','100k','-c:a','libopus','-y',fixture],{timeout:30000});
    const media=await readFile(fixture);
    const job=await call('',JSON.stringify({scenes:3}),'application/json');
    id=job.id;
    const outOfOrder=await fetch(base+'/'+id+'/scene/1',{method:'POST',headers:{origin,'content-type':'video/webm'},body:media});
    assert.equal(outOfOrder.status,409);
    for(let i=0;i<3;i++){
        const next=await call('/'+id+'/scene/'+i,media,'video/webm');
        assert.equal(next.done,i+1);
    }
    const done=await call('/'+id+'/finish');
    assert.equal(done.state,'complete');
    const mp4=await fetch(base+'/'+id+'/download');
    assert.equal(mp4.headers.get('content-type'),'video/mp4');
    const output=join(dir,'film.mp4');
    await writeFile(output,Buffer.from(await mp4.arrayBuffer()));
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output],{encoding:'utf8'}));
    const video=probe.streams.find(s=>s.codec_type==='video');
    const audio=probe.streams.find(s=>s.codec_type==='audio');
    assert.deepEqual([video.width,video.height,video.codec_name,audio.codec_name],[720,1280,'h264','aac']);
    const duration=Number(probe.format.duration);
    assert.ok(duration>122 && duration<125,`Expected ~123 s; got ${duration}`);
    console.log(`3-scene queue: ${duration.toFixed(2)} seconds, 720×1280 H.264/AAC MP4.`);
} finally {
    if(id) await call('/'+id+'/cancel').catch(()=>{});
    await rm(dir,{recursive:true,force:true});
}
