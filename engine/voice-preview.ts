import { deleteStoredProject, listStoredProjects, openStoredProject, saveStoredProject } from './project-store.js';
import type { ProjectMeta } from './project-store.js';
export { deleteStoredProject, listStoredProjects };
import { convertAndDownload, recordVeranda } from './veranda-export.js';
import { actorFor, drawMouths, mouthAmount, stageMouths } from './veranda-actors.js';
import { planTimeline, estimateTimeline } from './dialogue-timeline.js';
import type { TimelineInput, TimelinePlan, VisualCueInput } from './dialogue-timeline.js';

const clips = new Map<number, { blob: Blob; duration: number }>();
let context: AudioContext | undefined;
let epoch = 0;
let timeline: { nodes: AudioBufferSourceNode[]; frame: number; progress: HTMLProgressElement; stage: HTMLElement | null } | undefined;
let visualRun: { frame: number; progress: HTMLProgressElement; previewFrame: HTMLElement | null; captionEl: HTMLElement | null } | undefined;

function getContext(): AudioContext {
    return context ??= new AudioContext();
}
function stopVisualPreview(): void {
    const run = visualRun;
    if (!run) return;
    visualRun = undefined;
    cancelAnimationFrame(run.frame);
    run.progress.value = 0;
    run.progress.closest<HTMLElement>('.bc-workspace')?.style.setProperty('--bc-playhead', '0');
    if (run.captionEl) run.captionEl.textContent = '';
    drawMouths(run.previewFrame?.querySelector<HTMLElement>('.veranda-stage') ?? null, null, 0);
}
export function stopTimeline(): void {
    epoch++;
    stopVisualPreview();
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
let audition: { url: string; player: HTMLAudioElement } | undefined;
let auditionRequest: AbortController | undefined;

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
export interface CatalogueVoice { voiceId: string; name: string; gender?: string }

export async function getElevenLabsVoices(): Promise<CatalogueVoice[]> {
    const response = await checked(await fetch('/api/voice/catalog', {cache:'no-store'}));
    const result = await response.json().catch(() => null);
    if (!Array.isArray(result?.voices)) throw new Error('Could not load the ElevenLabs voice catalogue.');
    return result.voices;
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
export function stopAudition(): void {
    auditionRequest?.abort();
    auditionRequest = undefined;
    if (!audition) return;
    const { player, url } = audition;
    audition = undefined;
    player.pause();
    player.removeAttribute('src');
    player.load();
    URL.revokeObjectURL(url);
}
export function discardLines(lines: number[]): void {
    stopTimeline();
    for (const line of lines) {
        if (playing?.line === line) stop();
        totalBytes -= clips.get(line)?.blob.size ?? 0;
        clips.delete(line);
    }
}
export function clearVoicePreviews(): void { stopAudition(); stopTimeline(); stop(); clips.clear(); totalBytes = 0; }
export async function disposeVoicePreviews(): Promise<void> {
    clearVoicePreviews();
    if (context && context.state !== 'closed') await context.close();
    context = undefined;
}

async function synthesizeLine(voiceId: string, text: string, provider: string, signal?: AbortSignal): Promise<Blob> {
    const response = await checked(await fetch('/api/voice/line', {
        method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(provider === 'elevenlabs' ? {voiceId,text} : {voiceId,text,provider}), signal,
    }));
    const blob = await response.blob();
    if (!blob.type.startsWith('audio/') || !blob.size) throw new Error('No audio was returned. Use the Bideocart local server.');
    return blob;
}

export async function auditionLine(element: HTMLAudioElement, voiceId: string, text: string, provider: string = 'elevenlabs'): Promise<void> {
    if (!element) throw new Error('The audition player is unavailable.');
    stopAudition();
    stopTimeline();
    stop();
    const controller = new AbortController();
    auditionRequest = controller;
    try {
        const blob = await synthesizeLine(voiceId,text,provider,controller.signal);
        if (auditionRequest !== controller) return;
        const url = URL.createObjectURL(blob);
        const run = {player:element,url};
        audition = run;
        element.src = url;
        try { await element.play(); }
        catch (error) {
            if (error instanceof DOMException && error.name === 'NotAllowedError') return;
            if (controller.signal.aborted) return;
            if (auditionRequest === controller) auditionRequest = undefined;
            if (audition === run) stopAudition();
            throw new Error('This audition could not be played.');
        }
    } catch (error) {
        if (!controller.signal.aborted) throw error;
    } finally {
        if (auditionRequest === controller) auditionRequest = undefined;
    }
}

export async function generateLine(line: number, voiceId: string, text: string, provider: string = 'elevenlabs'): Promise<void> {
    stopAudition();
    const blob = await synthesizeLine(voiceId,text,provider);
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
    stopAudition();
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

export interface VisualSceneInput { id: string; lines: (Omit<VisualCueInput, 'duration'>)[] }
interface DotNetCallback { invokeMethodAsync(method: string, ...args: unknown[]): Promise<unknown> }

export async function playVisualPreview(
    progress: HTMLProgressElement,
    scenes: VisualSceneInput[],
    previewFrame: HTMLElement | null,
    captionEl: HTMLElement | null,
    callback?: DotNetCallback
): Promise<void> {
    if (!scenes.length) throw new Error('Load a script before playing the video preview.');
    stopAudition();
    stopTimeline();
    stop();

    const segments: { id: string; start: number; end: number; plan: TimelinePlan; texts: Map<number, string> }[] = [];
    let cursor = 0;
    for (const scene of scenes) {
        if (!scene.lines.length) continue;
        const texts = new Map(scene.lines.map(l => [l.line, l.text]));
        const estimated = estimateTimeline(scene.lines);
        const plan = planTimeline(scene.lines.map((line, idx) => ({
            ...line,
            duration: clips.get(line.line)?.duration ?? estimated.cues[idx]?.duration ?? 2.5,
        })));
        const dur = plan.duration ?? 2.5;
        segments.push({ id: scene.id, start: cursor, end: cursor + dur, plan, texts });
        cursor += dur;
    }
    if (!segments.length || cursor <= 0) throw new Error('Add dialogue or narration to play the preview.');

    const total = cursor;
    progress.max = total;
    progress.value = 0;
    const studio = progress.closest<HTMLElement>('.bc-workspace');
    studio?.style.setProperty('--bc-playhead', '0');

    const startMs = performance.now();
    let lastSceneId = '';
    let lastCueLine = -1;
    const run = { frame: 0, progress, previewFrame, captionEl };
    visualRun = run;

    const tick = (now: number) => {
        if (visualRun !== run) return;
        const elapsed = (now - startMs) / 1000;
        const clamped = Math.min(total, Math.max(0, elapsed));
        progress.value = clamped;

        const seg = segments.find(s => clamped >= s.start && clamped < s.end) ?? segments[segments.length - 1];
        const local = Math.max(0, clamped - seg.start);
        const segDuration = Math.max(0.1, seg.end - seg.start);
        studio?.style.setProperty('--bc-playhead', String(Math.min(1, local / segDuration)));

        if (seg.id !== lastSceneId) {
            lastSceneId = seg.id;
            void callback?.invokeMethodAsync('OnPreviewSceneChanged', seg.id).catch(() => {});
        }

        const cue = seg.plan.cues.find(c => c.start !== null && c.end !== null && local >= c.start && local < c.end);
        if (cue && cue.line !== lastCueLine) {
            lastCueLine = cue.line;
            void callback?.invokeMethodAsync('OnPreviewCueChanged', cue.line).catch(() => {});
        }
        if (captionEl) captionEl.textContent = cue ? (seg.texts.get(cue.line) ?? '') : '';

        const stage = previewFrame?.querySelector<HTMLElement>('.veranda-stage') ?? null;
        const actor = cue ? actorFor(cue.speaker, cue.lane, cue.actorId) : null;
        drawMouths(stage, actor, actor ? 0.28 + 0.62 * Math.abs(Math.sin(elapsed * 12)) : 0);

        if (elapsed < total) {
            run.frame = requestAnimationFrame(tick);
        } else {
            stopVisualPreview();
            void callback?.invokeMethodAsync('OnPreviewFinished').catch(() => {});
        }
    };

    run.frame = requestAnimationFrame(tick);
}

export async function playTimeline(progress: HTMLProgressElement, lines: LineInput[], stage: HTMLElement | null = null, callback?: DotNetCallback): Promise<void> {
    const plan = getSceneTimeline(lines);
    if (plan.duration === null || !plan.cues.length) throw new Error('Generate every line in this scene before playing its timeline.');
    stopAudition();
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
    let lastCueLine = -1;
    const tick = () => {
        if (timeline !== run) return;
        const elapsed = ctx.currentTime - start;
        progress.value = Math.min(duration, Math.max(0, elapsed));
        studio?.style.setProperty("--bc-playhead", String(progress.value / duration));
        const index = plan.cues.findIndex(c => c.start !== null && c.end !== null && elapsed >= c.start && elapsed < c.end);
        const cue = index < 0 ? null : plan.cues[index];
        if (cue && cue.line !== lastCueLine) {
            lastCueLine = cue.line;
            void callback?.invokeMethodAsync('OnPreviewCueChanged', cue.line).catch(() => {});
        }
        if (stage) {
            const actor = cue ? actorFor(cue.speaker,cue.lane,cue.actorId) : null;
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

export async function exportVerandaScene(stage:HTMLElement, lines:LineInput[], cueStages?:HTMLElement | null):Promise<number> {
    if (!stage) throw new Error('Open the illustrated veranda preview first.');
    const plan=getSceneTimeline(lines);
    if (plan.duration === null || plan.duration>60)
        throw new Error('Generate all lines and keep the test scene under one minute.');
    stopAudition();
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
    return convertAndDownload(await recordVeranda(ctx,stage,plan,buffers,cueStages));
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
export async function exportFilm(stage:HTMLElement | null, scenes:QueueScene[], progress:HTMLProgressElement, status:HTMLOutputElement, stages?:HTMLElement | null):Promise<string>{
    if((!stage && !stages) || !scenes.length) throw new Error('No reviewed illustrated scenes to render.');
    const stageMap = new Map(Array.from(stages?.querySelectorAll<HTMLElement>('.veranda-stage[data-stage-scene]') ?? [])
        .map(element=>[element.dataset.stageScene,element]));
    const sceneStages = scenes.map(scene=>{
        const found = stages ? stageMap.get(scene.id) : stage;
        if(!found) throw new Error('A reviewed scene has no preview to render.');
        const mouths=stageMouths(found);
        if(!found.querySelector('svg') || scene.lines.some(line=>{
            if(line.lane !== 'character') return false;
            const actor=actorFor(line.speaker,line.lane,line.actorId);
            return !actor || !mouths.has(actor);
        })) throw new Error('A reviewed scene is missing its illustrated cast.');
        return found;
    });
    const plans=scenes.map(s=>getSceneTimeline(s.lines));
    if(plans.some(p=>p.duration===null || p.duration>60)) throw new Error('All scenes need complete audio and must be at most one minute each.');
    stopAudition();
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
            const webm=await recordVeranda(ctx,sceneStages[i],plans[i],buffers,stages);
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
