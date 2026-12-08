import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const limit = 32 * 1024 * 1024;
function renderError(status,message) { return Object.assign(new Error(message),{status}); }

export async function readWebm(req) {
    const type = req.headers['content-type']?.split(';')[0].trim();
    if (type !== 'video/webm') throw renderError(415,'Expected a browser WebM capture.');
    if (Number(req.headers['content-length'] ?? 0) > limit) throw renderError(413,'Capture is larger than 32 MB.');
    const parts=[];
    let bytes=0;
    for await (const chunk of req) {
        bytes+=chunk.length;
        if(bytes>limit) throw renderError(413,'Capture is larger than 32 MB.');
        parts.push(chunk);
    }
    const buffer=Buffer.concat(parts);
    if(buffer.length<4 || buffer.readUInt32BE(0)!==0x1a45dfa3) throw renderError(400,'Invalid WebM capture.');
    return buffer;
}

export async function encodeSceneMp4(webm) {
    const dir=await mkdtemp(join(tmpdir(),'bideocart-scene-'));
    try {
        const input=join(dir,'scene.webm'), output=join(dir,'scene.mp4');
        await writeFile(input,webm);
        const args=['-nostdin','-v','error','-threads','2','-protocol_whitelist','file','-f','matroska','-i',input,
          '-map','0:v:0','-map','0:a:0','-t','61','-vf','scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1',
          '-r','30','-c:v','libx264','-preset','veryfast','-crf','22','-pix_fmt','yuv420p','-threads','2',
          '-c:a','aac','-b:a','128k','-movflags','+faststart','-y',output];
        await new Promise((resolve,reject)=>{
            const child=spawn('ffmpeg',args,{stdio:'ignore',windowsHide:true});
            const timer=setTimeout(()=>{child.kill('SIGKILL');reject(renderError(504,'Local MP4 encoding timed out.'));},85000);
            child.once('error',error=>{clearTimeout(timer);reject(renderError(503,error.code==='ENOENT'
                ? 'Install FFmpeg with libx264 and add it to PATH.' : 'Could not start the local FFmpeg encoder.'));});
            child.once('close',code=>{clearTimeout(timer);if(code===0)resolve();else reject(renderError(422,'FFmpeg could not encode both the video and audio tracks.'));});
        });
        return await readFile(output);
    } finally { await rm(dir,{recursive:true,force:true}); }
}
