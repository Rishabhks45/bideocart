import { poseAt, renderSvg } from './character.js';
import { compileStory, locateStory } from './story.js';

type Compiled = ReturnType<typeof compileStory>;
type Frame = ReturnType<typeof locateStory>;
type Appearance = Compiled['characters'][number]['appearance'];
const svgByAppearance = new WeakMap<Appearance, string>();
type Sprite = {
    art: string;
    facing: number;
    x: number;
    y: number;
    scale: number;
    tint: string;
};

const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 24;
const MAX_EXPORT_DURATION = 120;
const canvasByHost = new WeakMap<HTMLElement, Studio>();
const ratios = { '9:16':9/16, '4:5':4/5, '1:1':1, '16:9':16/9 } as const;
const themes = ['classic','moonlight','parchment'] as const;
type Theme = typeof themes[number];
type Ratio = keyof typeof ratios;
type Options = { theme: Theme; ratio: Ratio; quality: number };
const defaults: Options = { theme:'classic', ratio:'9:16', quality:720 };

function validateOptions(theme: string, ratio: string, quality: number): Options {
    if (!themes.includes(theme as Theme) || !Object.hasOwn(ratios,ratio) || ![720,1080].includes(quality))
        throw new Error('Choose a supported look, frame size and quality.');
    return { theme:theme as Theme, ratio:ratio as Ratio, quality };
}
function dimensions(ratio: Ratio, quality: number) {
    const r=ratios[ratio];
    const even=(n:number)=>Math.round(n/2)*2;
    return r<=1 ? {width:quality,height:even(quality/r)} : {width:even(quality*r),height:quality};
}

export async function readScriptFile(input: HTMLInputElement, extension = ".json") {
    const f=input.files?.[0];
    if (!f) return null;
    try {
        if(!f.name.toLowerCase().endsWith(extension)) throw new Error('Choose a ' + extension + ' script file.');
        if(f.size>1_000_000) throw new Error('Choose a script file smaller than 1 MB.');
        return await f.text();
    } finally { input.value=''; }
}
export async function copyText(value:string){
    if(!navigator.clipboard?.writeText)throw new Error('Clipboard is unavailable; open the prompt to copy it manually.');
    await navigator.clipboard.writeText(value);
}

class Studio {
    readonly canvas = document.createElement('canvas');
    readonly scratch = document.createElement('canvas');
    readonly context: CanvasRenderingContext2D;
    readonly staging: CanvasRenderingContext2D;
    readonly original: Compiled;
    project: Compiled;
    options: Options;
    voice?: AudioBuffer;
    voiceEnergy?: Float32Array;
    audio?: AudioContext;
    source?: AudioBufferSourceNode;
    position = 0;
    frame = 0;
    version = 0;
    exporting = false;
    disposed = false;
    playing = false;

    constructor(readonly host: HTMLElement, raw: string | object, options: Options) {
        this.original = this.project = compileStory(raw);
        this.options=options;
        this.resize();
        this.canvas.className = 'block h-full w-full object-contain';
        this.canvas.setAttribute('role', 'img');
        this.canvas.setAttribute('aria-label', 'Animated mythology storyboard');
        this.context = context2d(this.canvas);
        this.staging = context2d(this.scratch);
        host.replaceChildren(this.canvas);
    }

    resize() {
        const size=dimensions(this.options.ratio,720);
        for(const canvas of [this.canvas,this.scratch]){
            canvas.width=size.width;canvas.height=size.height;
        }
    }
}
function stopVoice(state: Studio) {
    if (!state.source) return;
    try { state.source.stop(); } catch { /* Already finished. */ }
    state.source.disconnect();
    state.source=undefined;
}
async function audioReady(state:Studio) {
    state.audio ??= new AudioContext();
    await state.audio.resume();
    return state.audio;
}
function startVoice(state:Studio, ac:AudioContext, when:number, offset:number, destination:AudioNode) {
    if(!state.voice || offset>=state.voice.duration)return;
    const node=ac.createBufferSource();
    node.buffer=state.voice;node.connect(destination);node.start(when,offset);
    state.source=node;
}
function retime(story:Compiled, duration:number):Compiled{
    const factor=duration/story.duration;
    return {...story,duration,scenes:story.scenes.map(scene=>({...scene,
        start:scene.start*factor,end:scene.end*factor,duration:scene.duration*factor,
        dialogue:scene.dialogue.map(cue=>({...cue,start:cue.start*factor,duration:cue.duration*factor})),
    }))};
}
function envelope(audio:AudioBuffer){
    const result=new Float32Array(Math.ceil(audio.duration*50));
    const samples=audio.getChannelData(0);
    const span=Math.max(1,Math.round(audio.sampleRate/50));
    for(let i=0;i<result.length;i++){
        const start=i*span,end=Math.min(samples.length,start+span);
        let sum=0,count=0;
        for(let j=start;j<end;j+=4){sum+=samples[j]*samples[j];count++;}
        result[i]=count ? Math.sqrt(sum/count) : 0;
    }
    const peaks=result.slice().sort();
    const typical=Math.max(.04,peaks[Math.floor(peaks.length*.88)]??0);
    for(let i=0;i<result.length;i++)result[i]=Math.min(1,Math.max(0,(result[i]-.012)/typical));
    return result;
}
function voiceGain(studio:Studio,seconds:number){
    if(!studio.voiceEnergy)return undefined;
    const index=Math.max(0,Math.floor(seconds*50));
    return (studio.voiceEnergy[index]??0)*.7+(studio.voiceEnergy[index+1]??0)*.3;
}
export async function setVoice(target: string|HTMLElement, input: HTMLInputElement) {
    const f=input.files?.[0];if(!f)return null;
    const state=getStudio(target);
    try{
        if(f.size>35_000_000)throw new Error('Use a recording smaller than 35 MB.');
        const decoder=new OfflineAudioContext(1,1,44100);
        let audio:AudioBuffer;
        try { audio=await decoder.decodeAudioData(await f.arrayBuffer()); }
        catch { throw new Error('Could not decode this recording. Try WAV or MP3.'); }
        if(audio.duration<1 || audio.duration>MAX_EXPORT_DURATION)throw new Error('Choose a recording between 1 and 120 seconds.');
        if(state.disposed)throw new Error('The storyboard closed before the voice loaded.');
        pause(target);state.voice=audio;state.voiceEnergy=envelope(audio);state.project=retime(state.original,audio.duration);
        await show(state,0);
        return {name:f.name,duration:audio.duration,scenes:state.project.scenes.map(({title,start})=>({title,start}))};
    }finally{input.value='';}
}
export async function clearVoice(target:string|HTMLElement){
    const state=getStudio(target);
    pause(target);state.voice=undefined;state.voiceEnergy=undefined;state.project=state.original;
    await show(state,0);return {duration:state.project.duration,scenes:state.project.scenes.map(({title,start})=>({title,start}))};
}
export async function configure(target:string|HTMLElement,theme:string,ratio:string,quality:number){
    const state=getStudio(target);if(state.exporting)return;
    const next=validateOptions(theme,ratio,quality);
    pause(target);state.options=next;state.resize();await show(state,state.position);
}

function context2d(canvas: HTMLCanvasElement) {
    const c = canvas.getContext('2d', { alpha: false });
    if (!c) throw new Error('This browser does not support a 2D canvas.');
    return c;
}

function hostElement(target: string | HTMLElement): HTMLElement {
    const el = typeof target === 'string' ? document.getElementById(target) : target;
    if (!(el instanceof HTMLElement)) throw new Error('The storyboard stage was not found.');
    return el;
}

function getStudio(target: string | HTMLElement) {
    const state = canvasByHost.get(hostElement(target));
    if (!state) throw new Error('Open a valid storyboard before previewing or exporting.');
    return state;
}

export async function mount(target: string | HTMLElement, storyJson: string | object, theme='classic', ratio='9:16', quality=720) {
    const host = hostElement(target);
    const state = new Studio(host, storyJson, validateOptions(theme,ratio,quality));
    const previous = canvasByHost.get(host);
    if (previous) dispose(previous);
    canvasByHost.set(host, state);
    await show(state, 0);
    return state.project.duration;
}

function dispose(state: Studio) {
    state.disposed = true;
    stopVoice(state);
    void state.audio?.close().catch(()=>undefined);
    state.version++;
    cancelAnimationFrame(state.frame);
}

export function unmount(target: string | HTMLElement) {
    const host = hostElement(target);
    const state = canvasByHost.get(host);
    if (!state) return;
    dispose(state);
    canvasByHost.delete(host);
    host.replaceChildren();
    delete host.dataset.sceneId;
    delete host.dataset.speakerId;
}

export function pause(target: string | HTMLElement) {
    const state = getStudio(target);
    cancelAnimationFrame(state.frame);
    state.frame = 0;
    state.playing = false;
    stopVoice(state);
    state.version++;
}

export function getPosition(target: string | HTMLElement) {
    return getStudio(target).position;
}

export async function seek(target: string | HTMLElement, seconds: number) {
    const state = getStudio(target);
    pause(target);
    await show(state, seconds);
}

export async function play(target: string | HTMLElement) {
    const state = getStudio(target);
    pause(target);
    const beginning = state.position >= state.project.duration ? 0 : state.position;
    const audio = state.voice ? await audioReady(state) : undefined;
    if(state.disposed)return;
    const start = performance.now();
    const audioStart = audio ? audio.currentTime + .06 : 0;
    if(audio)startVoice(state,audio,audioStart,beginning,audio.destination);
    const advance = async (now: number) => {
        state.frame = 0;
        const position = Math.min(state.project.duration, beginning + Math.max(0,audio ? audio.currentTime-audioStart : (now-start)/1000));
        const committed = await show(state, position);
        if (committed && state.playing && position < state.project.duration) {
            state.frame = requestAnimationFrame(advance);
        }
    };
    state.playing = true;
    state.frame = requestAnimationFrame(advance);
}

async function show(state: Studio, seconds: number) {
    const version = ++state.version;
    const position = Math.min(state.project.duration, Math.max(0, Number.isFinite(seconds) ? seconds : 0));
    const frame = locateStory(state.project, position);
    const sprites = await loadSprites(state.project, frame, voiceGain(state,position));
    if (version !== state.version || state.disposed) return false;
    paint(state.staging, state.project, frame, sprites, state.options.theme);
    state.context.drawImage(state.scratch, 0, 0);
    state.position = position;
    state.host.dataset.sceneId = frame.scene.id;
    state.host.dataset.speakerId = frame.dialogue?.speakerId ?? '';
    return true;
}

function transparentRig(c: Appearance, seconds: number, speechElapsed?: number, energy?:number): string {
    const p = poseAt(seconds, c.motion === 'talk' ? 'idle' : c.motion);
    const mouth = speechElapsed === undefined ? 1 : energy===undefined ? poseAt(speechElapsed, 'talk').mouth : 1 + energy*.88;
    let art = svgByAppearance.get(c);
    if (!art) {
        art = renderSvg(c)
            .replace('width="100%" height="100%"', 'width="480" height="600"')
            .replace(/<\/defs>[\s\S]*?(?=<g data-rig="body")/, '</defs>');
        svgByAppearance.set(c, art);
    }
    return art
        .replace('data-rig="body"', `data-rig="body" transform="translate(0 ${p.breath})"`)
        .replace('translate(240 190)', `translate(240 190) scale(1 ${p.blink})`)
        .replace('translate(240 220)', `translate(240 220) scale(1 ${mouth})`)
        .replace('rotate(0 178 268)', `rotate(${p.arm} 178 268)`)
        .replace('data-rig="right"', `data-rig="right" transform="rotate(${-p.arm} 302 268)"`);
}

async function loadSprites(story: Compiled, frame: Frame, energy?:number) {
    const sprites: Sprite[] = [];
    for (const actor of frame.scene.actors) {
        const character = story.characters.find(c => c.id === actor.characterId);
        if (!character) continue;
        const speaking = actor.characterId === frame.dialogue?.speakerId;
        sprites.push({
            art: transparentRig(character.appearance, frame.localTime, speaking ? frame.localTime - (frame.dialogue?.start ?? 0) : undefined, energy),
            facing: actor.facing === 'left' ? -1 : 1,
            x: actor.x,
            y: actor.y,
            scale: actor.scale ?? 1,
            tint: speaking ? '#ffd183' : '#c89c65',
        });
    }
    return Promise.all(sprites.sort((a, b) => a.y - b.y).map(async sprite => {
        const image = new Image();
        const url = URL.createObjectURL(new Blob([sprite.art], { type: 'image/svg+xml' }));
        try {
            image.src = url;
            await image.decode();
            return { ...sprite, image };
        } finally {
            URL.revokeObjectURL(url);
        }
    }));
}

function rand(seed: string) {
    let n = 2166136261;
    for (const char of seed) n = Math.imul(n ^ char.codePointAt(0)!, 16777619);
    return () => {
        n = Math.imul(1664525, n) + 1013904223 | 0;
        return (n >>> 0) / 4294967296;
    };
}

function landscape(g: CanvasRenderingContext2D, name: string, progress: number, theme: Theme) {
    const t = name.toLowerCase();
    const forest = /forest|jungle|grove|van\b|वन|जंगल/.test(t);
    const water = /river|lake|ocean|coast|नदी|समुद्र/.test(t);
    const night = /night|moon|dark|रात्रि|रात|चाँद/.test(t);
    const stone = /temple|palace|court|city|मंदिर|महल|सभा/.test(t);
    const palette = theme==='moonlight' ? ['#10162e','#465686','#d9cbef','#26395d','#141f3c']
        : theme==='parchment' ? ['#3b2b28','#996b47','#f1c180','#734c3c','#3c2928']
        : night ? ['#101629', '#40425c', '#e7d5b6', '#1c2739', '#101723']
        : forest ? ['#112a30', '#52705c', '#d8b575', '#283b36', '#0c2020']
        : water ? ['#253549', '#7b9097', '#e6c096', '#3a505a', '#111f28']
        : ['#3f2439', '#a26358', '#f4bd7c', '#4b3440', '#241c26'];
    const height = HEIGHT, width = WIDTH;
    const random = rand(name);
    const sky = g.createLinearGradient(0, 0, 0, height);
    for (const [offset, color] of [[0, palette[0]], [.53, palette[1]], [.67, palette[2]], [1, palette[4]]] as const) sky.addColorStop(offset, color);
    g.fillStyle = sky;
    g.fillRect(0, 0, width, height);
    const sx = 140 + random() * 420;
    const glow = g.createRadialGradient(sx, 335, 12, sx, 335, 250);
    glow.addColorStop(0, palette[2]);
    glow.addColorStop(1, palette[2] + '00');
    g.globalAlpha = .35;
    g.fillStyle = glow;
    g.fillRect(0, 0, width, height);
    g.globalAlpha = 1;
    g.fillStyle = palette[2] + 'b0';
    g.beginPath(); g.arc(sx, 335, night ? 30 : 57, 0, 2 * Math.PI); g.fill();
    for (let i = 0; i < 68; i++) {
        const x = random() * width, y = random() * height * .75;
        g.fillStyle = palette[2] + (i % 5 ? '35' : '7a');
        g.beginPath(); g.arc(x, y, random() * 2 + .5, 0, 2 * Math.PI); g.fill();
    }
    for (let row = 0; row < 4; row++) {
        const mid = 695 + row * 109;
        g.beginPath();
        g.moveTo(-100, height);
        for (let x = -100; x <= width + 100; x += 65) {
            const y = mid - random() * (row < 2 ? 169 : 92);
            g.lineTo(x + (progress - .5) * (row + 1) * 12, y);
        }
        g.lineTo(width + 100, height);
        g.closePath();
        g.globalAlpha = row === 0 ? .32 : row === 1 ? .51 : .95;
        g.fillStyle = row < 2 ? palette[3] : palette[4];
        g.fill();
    }
    g.globalAlpha = 1;
    if (forest || stone || water) {
        g.fillStyle = palette[4] + 'e6';
        for (const x of [45, 122, 575, 663]) {
            const top = 635 + random() * 200;
            if (forest) {
                g.fillRect(x, top, 13, height - top);
                for (let j = 0; j < 5; j++) {
                    const y = top + j * 52;
                    g.beginPath(); g.moveTo(x + 7, y - 82); g.lineTo(x - 68 + j * 5, y + 32); g.lineTo(x + 83 - j * 5, y + 28); g.fill();
                }
            } else if (stone) {
                g.fillRect(x, top, 18, height - top);
                g.fillRect(x - 6, top, 30, 16);
                g.beginPath(); g.moveTo(x - 9, top); g.lineTo(x + 10, top - 43); g.lineTo(x + 29, top); g.fill();
            } else {
                for (let j = 0; j < 6; j++) {
                    g.fillStyle = palette[2] + '25';
                    g.fillRect(x + (random() - .5) * 65, top + j * 35, 34 + random() * 90, 2);
                }
            }
        }
    }
    const vignette = g.createRadialGradient(360, 610, 280, 360, 640, 760);
    vignette.addColorStop(0, '#070c1000');
    vignette.addColorStop(1, '#07080bbb');
    g.fillStyle = vignette;
    g.fillRect(0, 0, width, height);
}

function paint(g: CanvasRenderingContext2D, story: Compiled, frame: Frame, sprites: Awaited<ReturnType<typeof loadSprites>>, theme:Theme) {
    const scale=g.canvas.height/HEIGHT;
    const width=g.canvas.width/scale;
    g.setTransform(scale,0,0,scale,0,0);
    g.save();g.scale(width/WIDTH,1);
    landscape(g, frame.scene.background, frame.localTime / frame.scene.duration, theme);
    g.restore();
    for (const actor of sprites) {
        g.save();
        g.translate(actor.x * width, actor.y * HEIGHT);
        const factor = .8 * actor.scale;
        const halo = g.createRadialGradient(0, -340 * factor, 3, 0, -340 * factor, 149 * factor);
        halo.addColorStop(0, actor.tint + '40');
        halo.addColorStop(1, actor.tint + '00');
        g.fillStyle = halo;
        g.fillRect(-151 * factor, -490 * factor, 302 * factor, 302 * factor);
        g.fillStyle = '#05071093';
        g.beginPath(); g.ellipse(0, 9, 73 * factor, 12 * factor, 0, 0, Math.PI * 2); g.fill();
        g.scale(actor.facing * factor, factor);
        g.drawImage(actor.image, -240, -534, 480, 600);
        g.restore();
    }
    if (frame.scene.transition === 'fade' && frame.index > 0) {
        g.fillStyle = `rgba(7,8,14,${1 - Math.min(1, frame.localTime / .35)})`;
        g.fillRect(0, 0, width, HEIGHT);
    }
    g.textAlign = 'left';
    g.fillStyle = '#ffe4b7';
    g.font = '600 22px system-ui, sans-serif';
    g.fillText(`SCENE ${String(frame.index + 1).padStart(2, '0')}`, 42, 73);
    g.fillStyle = '#fff9ed';
    g.font = '600 34px system-ui, sans-serif';
    g.fillText(frame.scene.title, 42, 119, width - 84);
    if (!frame.dialogue) return;
    const speaker = story.characters.find(c => c.id === frame.dialogue?.speakerId);
    g.font = '600 32px system-ui, "Noto Sans Devanagari", sans-serif';
    const lines = wrap(g, frame.dialogue.text, width - 132);
    const titleY = HEIGHT - 114 - lines.length * 42;
    g.fillStyle = '#0a0e19db';
    g.beginPath(); g.roundRect(42, titleY - 36, width - 84, 72 + lines.length * 42, 18); g.fill();
    g.fillStyle = '#ffd183';
    g.font = '650 23px system-ui, "Noto Sans Devanagari", sans-serif';
    g.fillText(speaker?.name ?? frame.dialogue.speakerId, 66, titleY, width - 132);
    g.fillStyle = '#fff9ed';
    g.font = '600 32px system-ui, "Noto Sans Devanagari", sans-serif';
    lines.forEach((line, i) => g.fillText(line, 66, titleY + 43 + i * 42, width - 132));
}

function wrap(g: CanvasRenderingContext2D, value: string, maxWidth: number) {
    const lines: string[] = [];
    let line = '';
    for (const word of value.trim().split(/\s+/u)) {
        const next = line ? `${line} ${word}` : word;
        if (line && g.measureText(next).width > maxWidth) {
            lines.push(line);
            if (lines.length === 3) return [...lines, '…'];
            line = word;
        } else {
            line = next;
        }
    }
    if (line) lines.push(line);
    return lines;
}

function startRecording(canvas: HTMLCanvasElement, audioTrack?: MediaStreamTrack) {
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') throw new Error('Video encoding is not supported in this browser.');
    const types = audioTrack ? ['video/mp4;codecs=avc1.4D002A,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'] : ['video/mp4;codecs=avc1.4D002A', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const stream = canvas.captureStream(FPS);
    if(audioTrack)stream.addTrack(audioTrack);
    for (const mimeType of types.filter(type => MediaRecorder.isTypeSupported(type))) {
        try {
            return { stream, recorder: new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 }) };
        } catch { /* Try the next supported encoder. */ }
    }
    stream.getTracks().forEach(track => track.stop());
    throw new Error('No supported MP4 or WebM video encoder is available.');
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));

export async function exportVideo(target: string | HTMLElement) {
    const studio = getStudio(target);
    if (studio.exporting) throw new Error('A video export is already running.');
    if (studio.project.duration > MAX_EXPORT_DURATION) throw new Error('Browser export is limited to two minutes per storyboard.');
    pause(target);
    studio.exporting = true;
    let recording: ReturnType<typeof startRecording> | undefined;
    let audioOutput: MediaStreamAudioDestinationNode | undefined;
    try {
        const canvas = document.createElement('canvas');
        const size=dimensions(studio.options.ratio,studio.options.quality);
        canvas.width=size.width;canvas.height=size.height;
        const output = context2d(canvas);
        const render = async (seconds: number) => {
            const frame = locateStory(studio.project, seconds);
            const sprites = await loadSprites(studio.project, frame, voiceGain(studio,seconds));
            if (studio.disposed) throw new Error('The storyboard closed before export finished.');
            paint(output, studio.project, frame, sprites, studio.options.theme);
        };
        await render(0);
        const ac=studio.voice ? await audioReady(studio) : undefined;
        audioOutput=ac?.createMediaStreamDestination();
        recording = startRecording(canvas,audioOutput?.stream.getAudioTracks()[0]);
        const { recorder } = recording;
        const chunks: Blob[] = [];
        const stopped = new Promise<Blob>((resolve, reject) => {
            recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
            recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
            recorder.onerror = () => reject(new Error('The browser could not encode this video.'));
        });
        void stopped.catch(() => undefined);
        recorder.start(250);
        const remaining = () => ac ? voiceStart-ac.currentTime : (start-performance.now())/1000;
        const voiceStart=ac ? ac.currentTime+.08 : 0;
        const start=performance.now();
        if(ac && audioOutput)startVoice(studio,ac,voiceStart,0,audioOutput);
        for (let index = 1; index / FPS < studio.project.duration; index++) {
            await delay((remaining()+index/FPS)*1000);
            await render(index / FPS);
            if (recorder.state !== 'recording') throw new Error('The video encoder stopped early.');
        }
        await delay((remaining()+studio.project.duration)*1000);
        recorder.stop();
        const blob = await stopped;
        if (!blob.size) throw new Error('The encoder did not produce a usable video.');
        const extension = /^video\/mp4/i.test(blob.type) ? 'mp4' : 'webm';
        const filename = `${studio.project.title.slice(0, 70).trim().replace(/[<>:"/\\|?*]/g, '-').replace(/\.+$/g, '') || 'bideocart'}.${extension}`;
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15_000);
        return { filename, mimeType: blob.type, bytes: blob.size };
    } finally {
        if (recording?.recorder.state === 'recording') recording.recorder.stop();
        stopVoice(studio);
        audioOutput?.stream.getTracks().forEach(track=>track.stop());
        recording?.stream.getTracks().forEach(track => track.stop());
        studio.exporting = false;
    }
}
