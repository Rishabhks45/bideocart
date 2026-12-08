import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { encodeSceneMp4, readWebm } from './scene-mp4.mjs';

const pending = new Map();
const expiry = 2 * 60 * 60 * 1000;
const maxJobs = 3;
function fail(status,message){throw Object.assign(new Error(message),{status});}
const clipPath=(job,index)=>join(job.dir,'scene-'+index+'.mp4');
const outfile=job=>join(job.dir,'film.mp4');
async function clear(job){pending.delete(job.id);await rm(job.dir,{recursive:true,force:true});}
async function purge(){
    const threshold=Date.now()-expiry;
    await Promise.all([...pending.values()].filter(j=>!j.busy&&j.changed<threshold).map(clear));
}
setInterval(()=>void purge().catch(()=>{}),60000).unref();

export async function createRender(total) {
    await purge();
    if (!Number.isInteger(total)||total<1||total>60)fail(400,'Choose between 1 and 60 reviewed scenes.');
    if(pending.size>=maxJobs)fail(429,'Finish downloading or cancel an existing render first.');
    const id=randomUUID(), dir=await mkdtemp(join(tmpdir(),'bideocart-film-'));
    const job={id,dir,total,done:0,busy:false,state:'queued',changed:Date.now()};
    pending.set(id,job);
    return publicState(job);
}
const publicState=j=>({id:j.id,total:j.total,done:j.done,state:j.state});
function get(id){
    const job=pending.get(id);
    if(!job)fail(404,'Render job expired or was not found.');
    job.changed=Date.now();
    return job;
}
export function renderStatus(id){return publicState(get(id));}

export async function appendScene(id,index,req) {
    const j=get(id);
    if(j.busy||j.state==='complete'||index!==j.done||index>=j.total)fail(409,'Upload the next expected scene.');
    j.busy=true;j.state='rendering';
    try {
        const mp4=await encodeSceneMp4(await readWebm(req));
        await writeFile(clipPath(j,index),mp4);
        j.done++;
        return publicState(j);
    } finally {j.busy=false;j.changed=Date.now();}
}
export async function finishRender(id){
    const j=get(id);
    if(j.busy||j.done!==j.total)fail(409,'Wait for all scenes to render.');
    if(j.state==='complete')return publicState(j);
    j.busy=true;j.state='joining';
    try{
        const list=join(j.dir,'scenes.txt');
        await writeFile(list,Array.from({length:j.total},(_,i)=>"file 'scene-"+i+".mp4'").join('\n')+'\n');
        await new Promise((resolve,reject)=>{
            const child=spawn('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file','-f','concat','-safe','1','-i',list,
                '-map','0:v:0','-map','0:a:0','-c','copy','-movflags','+faststart','-y',outfile(j)],{stdio:'ignore',windowsHide:true});
            const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Object.assign(new Error('Joining timed out.'),{status:504}));},85000);
            child.once('error',()=>{clearTimeout(timer);reject(Object.assign(new Error('Could not start FFmpeg.'),{status:503}));});
            child.once('close',code=>{clearTimeout(timer);if(code===0)resolve();else reject(Object.assign(new Error('FFmpeg could not join the scenes.'),{status:422}));});
        });
        j.state='complete';
        await Promise.all(Array.from({length:j.total},(_,i)=>rm(clipPath(j,i),{force:true}).catch(()=>{})));
        return publicState(j);
    } catch(error){j.state='rendering';throw error;}
    finally{j.busy=false;j.changed=Date.now();}
}
export async function downloadRender(id){
    const j=get(id);
    if(j.state!=='complete')fail(409,'The film is not ready.');
    const file=outfile(j);
    return {file,size:(await stat(file)).size};
}
export async function cancelRender(id){
    const j=get(id);
    if(j.busy)fail(409,'A scene is being encoded; wait for it to finish.');
    await clear(j);
}
