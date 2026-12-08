import { listStoredProjects, openStoredProject, saveStoredProject } from './project-store.js';
import type { ProjectMeta } from './project-store.js';
export { listStoredProjects };
import { convertAndDownload, recordVeranda } from './veranda-export.js';
import { actorFor, drawMouths, mouthAmount } from './veranda-actors.js';
import { planTimeline } from './dialogue-timeline.js';
import type { TimelineInput, TimelinePlan } from './dialogue-timeline.js';

const clips = new Map<number, { blob: Blob; duration: number }>();
let context: AudioContext | undefined;
let epoch = 0;
let timeline: { nodes: AudioBufferSourceNode[]; frame: number; progress: HTMLProgressElement; stage: HTMLElement | null } | undefined;

function getContext(): AudioContext {
    return context ??= new AudioContext();
}
export function stopTimeline(): void {
    epoch++;
    const run = timeline;
    if (!run) return;
    timeline = undefined;
    cancelAnimationFrame(run.frame);
    for (const node of run.nodes) {
        try { node.stop(); } catch { /* Already ended. */ }
        node.disconnect();
    }
    run.progress.value = 0;
    run.progress.closest<HTMLElement>(".bc-workspace")?.style.setProperty("--bc-playhead", "0");
    drawMouths(run.stage,null,0);
}

const maxBytes = 100_000_000;
let totalBytes = 0;
let playing: { line: number; url: string; player: HTMLAudioElement } | undefined;

async function checked(response: Response): Promise<Response> {
    if (response.ok) return response;
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? 'Start the Bideocart local server to use voice providers.');
}
export async function testVoiceConnection(provider: string = 'elevenlabs'): Promise<boolean> {
    const response = await checked(await fetch(provider === 'openai' ? '/api/voice/test/openai' : '/api/voice/test', {method:'POST'}));
    const result = await response.json().catch(() => null);
    if (result?.connected !== true) throw new Error('Start the Bideocart local server to use voice providers.');
    return true;
}
export type VoiceSettings = { providers: Record<string, boolean>; saved: Record<string, boolean> };

async function readVoiceSettings(response: Response): Promise<VoiceSettings> {
    const result = await (await checked(response)).json().catch(()=>null);
    if (!result?.providers || !result?.saved) throw new Error('Start the Bideocart local server to manage API keys.');
    return result;
}
export async function getVoiceSettings(): Promise<VoiceSettings> {
    return readVoiceSettings(await fetch('/api/voice/status', {cache:'no-store'}));
}
export async function updateVoiceSettings(provider: string, action: 'save'|'remove', key?: string): Promise<VoiceSettings> {
    return readVoiceSettings(await fetch('/api/voice/settings', {
        method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({provider,action,key}),
    }));
}

function stop(): void {
    if (!playing) return;
    playing.player.pause();
    playing.player.removeAttribute('src');
    playing.player.load();
    URL.revokeObjectURL(playing.url);
    playing = undefined;
}
export function discardLines(lines: number[]): void {
    stopTimeline();
    for (const line of lines) {
        if (playing?.line === line) stop();
        totalBytes -= clips.get(line)?.blob.size ?? 0;
        clips.delete(line);
    }
}
export function clearVoicePreviews(): void { stopTimeline(); stop(); clips.clear(); totalBytes = 0; }
export async function disposeVoicePreviews(): Promise<void> {
    clearVoicePreviews();
    if (context && context.state !== 'closed') await context.close();
    context = undefined;
}

export async function generateLine(line: number, voiceId: string, text: string, provider: string = 'elevenlabs'): Promise<void> {
    const response = await checked(await fetch('/api/voice/line', {
        method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(provider === 'elevenlabs' ? {voiceId,text} : {voiceId,text,provider}),
    }));
    const blob = await response.blob();
    if (!blob.type.startsWith('audio/') || !blob.size) throw new Error('No audio was returned. Use the Bideocart local server.');
    const newSize = totalBytes - (clips.get(line)?.blob.size ?? 0) + blob.size;
    if (newSize > maxBytes) throw new Error('This dialogue draft has reached the limit for in-memory voice clips.');
    const duration = (await getContext().decodeAudioData(await blob.arrayBuffer())).duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('This audio clip has no readable duration.');
    stopTimeline();
    if (playing?.line === line) stop();
    clips.set(line, {blob, duration});
    totalBytes = newSize;
}

export async function playLine(element: HTMLAudioElement, line: number): Promise<void> {
    const blob = clips.get(line)?.blob;
    if (!blob) throw new Error('Generate this line first.');
    stopTimeline();
    stop();
    const url = URL.createObjectURL(blob);
    playing = { line, url, player: element };
    element.src = url;
    try { await element.play(); }
    catch (error) {
        if (error instanceof DOMException && error.name === 'NotAllowedError') return;
        stop();
        throw new Error('This audio clip could not be played.');
    }
}

type LineInput = Omit<TimelineInput, 'duration'>;

export function getSceneTimeline(lines: LineInput[]): TimelinePlan {
    return planTimeline(lines.map(line => ({...line, duration: clips.get(line.line)?.duration ?? null})));
}

export async function playTimeline(progress: HTMLProgressElement, lines: LineInput[], stage: HTMLElement | null = null): Promise<void> {
    const plan = getSceneTimeline(lines);
    if (plan.duration === null || !plan.cues.length) throw new Error('Generate every line in this scene before playing its timeline.');
    stopTimeline();
    stop();
    const job = epoch;
    const ctx = getContext();
    await ctx.resume();
    const buffers: AudioBuffer[] = [];
    for (const cue of plan.cues) {
        if (job !== epoch) return;
        const clip = clips.get(cue.line);
        if (!clip) throw new Error('A line was removed. Generate it again.');
        buffers.push(await ctx.decodeAudioData(await clip.blob.arrayBuffer()));
    }
    if (job !== epoch) return;
    const start = ctx.currentTime + 0.08;
    const duration = plan.duration;
    progress.max = duration;
    progress.value = 0;
    const studio = progress.closest<HTMLElement>(".bc-workspace");
    studio?.style.setProperty("--bc-playhead", "0");
    const nodes = buffers.map(buffer => {
        const node = ctx.createBufferSource();
        node.buffer = buffer;
        node.connect(ctx.destination);
        return node;
    });
    const run = {nodes, frame: 0, progress, stage};
    drawMouths(stage,null,0);
    timeline = run;
    const tick = () => {
        if (timeline !== run) return;
        const elapsed = ctx.currentTime - start;
        progress.value = Math.min(duration, Math.max(0, elapsed));
        studio?.style.setProperty("--bc-playhead", String(progress.value / duration));
        if (stage) {
            const index = plan.cues.findIndex(c => c.start !== null && c.end !== null && elapsed >= c.start && elapsed < c.end);
            const cue = index < 0 ? null : plan.cues[index];
            const actor = cue ? actorFor(cue.speaker,cue.lane) : null;
            drawMouths(stage,actor,actor && cue?.start !== null && cue?.start !== undefined
                ? mouthAmount(buffers[index], elapsed - cue.start) : 0);
        }
        if (progress.value < duration) run.frame = requestAnimationFrame(tick);
        else {
            for (const node of nodes) node.disconnect();
            drawMouths(stage,null,0);
            timeline = undefined;
        }
    };
    try {
        for (const [i,node] of nodes.entries()) node.start(start + plan.cues[i].start!);
        run.frame = requestAnimationFrame(tick);
    } catch (error) {
        stopTimeline();
        throw error;
    }
}

export async function exportVerandaScene(stage:HTMLElement, lines:LineInput[]):Promise<number> {
    if (!stage) throw new Error('Open the illustrated veranda preview first.');
    const plan=getSceneTimeline(lines);
    if (plan.duration === null || plan.duration>60)
        throw new Error('Generate all lines and keep the test scene under one minute.');
    stopTimeline();
    stop();
    const ctx=getContext();
    await ctx.resume();
    const buffers:AudioBuffer[]=[];
    for(const cue of plan.cues) {
        const take=clips.get(cue.line);
        if(!take)throw new Error('A voice clip is missing.');
        buffers.push(await ctx.decodeAudioData(await take.blob.arrayBuffer()));
    }
    return convertAndDownload(await recordVeranda(ctx,stage,plan,buffers));
}

export async function saveProject(metadata: ProjectMeta): Promise<void> {
    const takes=[...clips].map(([line,clip])=>({line,...clip}));
    await saveStoredProject(metadata,takes);
}
export async function openProject(name:string):Promise<ProjectMeta & { ready:number[] }> {
    const result=await openStoredProject(name);
    clearVoicePreviews();
    const ready:number[]=[];
    for (const {line,blob,duration} of result.clips) {
        if (!Number.isInteger(line) || line<1 || !(blob instanceof Blob) || !blob.size || !Number.isFinite(duration) || duration<=0 || totalBytes+blob.size>maxBytes) continue;
        clips.set(line,{blob,duration});totalBytes+=blob.size;ready.push(line);
    }
    return {...result.metadata,ready};
}

interface QueueScene { id:string; title:string; lines:LineInput[] }
interface QueueResult { id:string; total:number; done:number; state:string }
async function jobCall(path:string,body?:Blob|string):Promise<QueueResult> {
    const headers = typeof body==='string'? {'content-type':'application/json'} : body instanceof Blob ? {'content-type':'video/webm'} : undefined;
    const response = await checked(await fetch('/api/render/jobs'+path,{
        method:'POST',body,headers,signal:AbortSignal.timeout(105_000),
    }));
    return response.json();
}
export async function exportFilm(stage:HTMLElement, scenes:QueueScene[], progress:HTMLProgressElement, status:HTMLOutputElement):Promise<string>{
    if(!stage || !scenes.length) throw new Error('No reviewed illustrated scenes to render.');
    if(scenes.some(s=>!s.lines.some(l=>actorFor(l.speaker,l.lane)) || s.lines.some(l=>l.lane==='character'&&!actorFor(l.speaker,l.lane))))
        throw new Error('The veranda renderer only supports Sudha, Chander and off-screen narration.');
    const plans=scenes.map(s=>getSceneTimeline(s.lines));
    if(plans.some(p=>p.duration===null || p.duration>60)) throw new Error('All scenes need complete audio and must be at most one minute each.');
    stopTimeline();stop();
    const ctx=getContext();
    await ctx.resume();
    const j=await jobCall('',JSON.stringify({scenes:scenes.length}));
    const path='/'+j.id;
    progress.max=scenes.length;
    progress.value=0;
    try {
        for (const [i,scene] of scenes.entries()){
            status.textContent='Rendering '+(i+1)+' of '+scenes.length+': '+scene.title;
            const buffers:AudioBuffer[]=[];
            for(const cue of plans[i].cues) {
                const line=clips.get(cue.line);
                if(!line) throw new Error('A scene audio take is missing.');
                buffers.push(await ctx.decodeAudioData(await line.blob.arrayBuffer()));
            }
            const webm=await recordVeranda(ctx,stage,plans[i],buffers);
            await jobCall(path+'/scene/'+i,webm);
            progress.value=i+1;
        }
        status.textContent='Joining scenes into one MP4…';
        const done=await jobCall(path+'/finish');
        if(done.state!=='complete')throw new Error('The film was not finished by the local encoder.');
        status.textContent='Render complete.';
        return '/api/render/jobs'+path+'/download';
    } catch(e) {
        status.textContent='Render failed.';
        try{await jobCall(path+'/cancel');}catch{/* Server cleanup expires unclaimed jobs. */}
        throw e;
    }
}

export async function clearFilm(link:string, progress:HTMLProgressElement, status:HTMLOutputElement):Promise<void> {
    const match=/^\/api\/render\/jobs\/([a-f0-9-]{36})\/download$/.exec(link);
    if(!match)throw new Error('The local render link is invalid.');
    await jobCall('/'+match[1]+'/cancel');
    progress.value=0;
    status.textContent='';
}
