import { actorFor, mouthAmount, stageMouths } from './veranda-actors.js';
import type { TimelinePlan } from './dialogue-timeline.js';

const width = 720;
const height = 1280;
const fps = 30;

function loadFrame(stage: HTMLElement): Promise<HTMLImageElement> {
    const svg = stage.querySelector('svg')?.cloneNode(true) as SVGSVGElement | undefined;
    if (!svg) throw new Error('The illustrated preview is unavailable.');
    svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
    for (const mouth of Array.from(svg.querySelectorAll('[data-mouth]'))) {
        mouth.querySelector('[data-open]')?.setAttribute('opacity','0');
        mouth.querySelector('[data-closed]')?.setAttribute('opacity','1');
    }
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
    const image=new Image();
    return new Promise((resolve,reject)=>{
        image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};
        image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Could not load the illustrated preview.'));};
        image.src=url;
    });
}

export async function recordVeranda(ctx:AudioContext, stage:HTMLElement, plan:TimelinePlan, buffers:AudioBuffer[], cueStages?:HTMLElement | null):Promise<Blob> {
    if (!plan.duration || plan.duration > 60 || buffers.length !== plan.cues.length)
        throw new Error('Test MP4 export requires a complete scene no longer than 60 seconds.');
    const mouths = stageMouths(stage);
    const cast = plan.cues.map(cue => {
        if (cue.lane !== 'character') return undefined;
        const id = actorFor(cue.speaker,cue.lane,cue.actorId);
        const mouth = id ? mouths.get(id) : undefined;
        if (!mouth) throw new Error('The scene preview does not include every speaking character.');
        return mouth;
    });
    if (!('MediaRecorder' in window)) throw new Error('Use a recent Chromium browser for video capture.');
    const mime = ['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm']
        .find(type=>MediaRecorder.isTypeSupported(type));
    if (!mime) throw new Error('This browser cannot capture WebM for local MP4 conversion.');
    const duration = plan.duration;
    const canvas = document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    const painter=canvas.getContext('2d');
    if (!painter || !canvas.captureStream) throw new Error('This browser cannot capture the preview.');
    const art = await loadFrame(stage);
    const cueFrames = new Map<number, HTMLImageElement>();
    if (cueStages) {
        for (const cue of plan.cues) {
            const cueEl = cueStages.querySelector<HTMLElement>(`[data-stage-cue="${cue.line}"] .veranda-stage`);
            if (cueEl) cueFrames.set(cue.line, await loadFrame(cueEl));
        }
    }
    painter.drawImage(cueFrames.get(plan.cues[0]?.line) ?? art,0,0,width,height);
    const video = canvas.captureStream(fps);
    const audio = ctx.createMediaStreamDestination();
    const combined = new MediaStream([...video.getVideoTracks(),...audio.stream.getAudioTracks()]);
    const sources: AudioBufferSourceNode[] = [];
    let recorder: MediaRecorder | undefined;
    let frame=0, watchdog=0;
    try {
        recorder = new MediaRecorder(combined,{mimeType:mime, videoBitsPerSecond:2_000_000,audioBitsPerSecond:128_000});
        const capture = recorder;
        const chunks: Blob[]=[];
        const done = new Promise<Blob>((resolve,reject)=>{
            capture.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
            capture.onstop=()=>{
                const blob=new Blob(chunks,{type:capture.mimeType});
                if (!blob.size) reject(new Error('The browser produced an empty capture.'));
                else resolve(blob);
            };
            capture.onerror=()=>reject(new Error('The browser could not capture the video.'));
            watchdog=window.setTimeout(()=>reject(new Error('Capture timed out. Keep the studio tab in front.')), (duration+8)*1000);
        });
        void done.catch(()=>{});
        const start = ctx.currentTime + .15;
        capture.start(250);
        for (const [i,buffer] of buffers.entries()) {
            const node=ctx.createBufferSource();
            node.buffer=buffer;
            node.connect(audio);
            sources.push(node);
            node.start(start+plan.cues[i].start!);
        }
        const draw = () => {
            const time = ctx.currentTime - start;
            const i=plan.cues.findIndex(c=>c.start!==null && c.end!==null && time>=c.start && time<c.end);
            const activeArt = (i >= 0 ? cueFrames.get(plan.cues[i].line) : undefined) ?? cueFrames.get(plan.cues[0]?.line) ?? art;
            painter.drawImage(activeArt,0,0,width,height);
            if(i>=0) {
                const mouth=cast[i];
                const level=mouth ? mouthAmount(buffers[i],time-plan.cues[i].start!) : 0;
                if(mouth && level>.05) {
                    const {x,y,rx,fill,scale} = mouth;
                    painter.beginPath();
                    painter.fillStyle=fill;
                    painter.ellipse(x*2,y*2,rx*2,(1.2+4.4*level)*2*scale,0,0,Math.PI*2);
                    painter.fill();
                }
            }
            if(time<duration+1/fps) frame=requestAnimationFrame(draw);
            else if(capture.state!=='inactive') capture.stop();
        };
        frame=requestAnimationFrame(draw);
        return await done;
    } finally {
        clearTimeout(watchdog);
        cancelAnimationFrame(frame);
        if(recorder?.state && recorder.state!=='inactive') recorder.stop();
        for(const track of combined.getTracks()) track.stop();
        for(const source of sources) {
            try {source.stop();} catch { /* Already complete. */ }
            source.disconnect();
        }
        audio.disconnect();
    }
}

export async function convertAndDownload(webm: Blob): Promise<number> {
    const response=await fetch('/api/render/scene-mp4',{
        method:'POST', headers:{'content-type':'video/webm'}, body:webm, signal:AbortSignal.timeout(100_000),
    });
    if(!response.ok) {
        const body=await response.json().catch(()=>null);
        throw new Error(body?.error ?? 'Start the Bideocart local server with FFmpeg to export MP4.');
    }
    const mp4=await response.blob();
    if(mp4.type!=='video/mp4' || !mp4.size) throw new Error('The local server did not return an MP4.');
    const url=URL.createObjectURL(mp4);
    const link=document.createElement('a');
    link.href=url; link.download='bideocart-veranda-9x16.mp4';
    document.body.append(link); link.click(); link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),30000);
    return mp4.size;
}
