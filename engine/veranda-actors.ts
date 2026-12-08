export type Actor = string;
export function actorFor(speaker: string, lane: string, actorId?: string | null): Actor | null {
    if (lane !== 'character') return null;
    if (actorId !== undefined) return actorId || null;
    const name = speaker.trim().normalize('NFKC').toLowerCase();
    if (/^(sudha|सुधा)$/u.test(name)) return 'sudha';
    if (/^(chander|chandar|chandra|चंदर|चन्दर|चंद्र)$/u.test(name)) return 'chander';
    return null;
}
export type MouthGeometry = { x:number; y:number; rx:number; fill:string; scale:number };
const builtinMouths = new Map<string,MouthGeometry>([
    ['sudha', {x:137,y:328,rx:4.9,fill:'#623238',scale:1}],
    ['chander', {x:227,y:327,rx:5.2,fill:'#5a3038',scale:1}],
]);
export function stageMouths(stage:HTMLElement):Map<Actor,MouthGeometry> {
    const mouths = new Map<Actor,MouthGeometry>();
    for (const {dataset} of Array.from(stage.querySelectorAll<SVGGElement>('svg [data-mouth]'))) {
        const { mouth, x, y, rx, fill, scale } = dataset;
        if (!mouth || mouths.has(mouth)) continue;
        if (x === undefined && y === undefined && rx === undefined) {
            const builtin = builtinMouths.get(mouth);
            if (builtin) mouths.set(mouth,builtin);
            continue;
        }
        const geom = {
            x:Number(x), y:Number(y), rx:Number(rx), scale: scale === undefined ? 1 : Number(scale),
            fill: fill && /^#[0-9a-f]{6}$/i.test(fill) ? fill : '#60323a',
        };
        if (Number.isFinite(geom.x) && geom.x >= 0 && geom.x <= 360 &&
            Number.isFinite(geom.y) && geom.y >= 0 && geom.y <= 640 &&
            Number.isFinite(geom.rx) && geom.rx > 0 && geom.rx <= 80 &&
            Number.isFinite(geom.scale) && geom.scale > 0 && geom.scale <= 10) mouths.set(mouth,geom);
    }
    return mouths;
}
export function mouthAmount(buffer: Pick<AudioBuffer,'getChannelData'|'sampleRate'|'numberOfChannels'>, time: number): number {
    if (!Number.isFinite(time) || time < 0 || !buffer.numberOfChannels) return 0;
    const channel = buffer.getChannelData(0);
    const index = Math.floor(time * buffer.sampleRate);
    if(index >= channel.length) return 0;
    const width = Math.max(16,Math.round(buffer.sampleRate * .025));
    let power = 0, seen = 0;
    for (let i = Math.max(0,index - width); i < Math.min(channel.length,index + width); i += 8) {
        power += channel[i] * channel[i];
        seen++;
    }
    const rms = seen ? Math.sqrt(power / seen) : 0;
    return Math.min(1,Math.max(0,(rms - .015) * 11));
}
export function drawMouths(stage:HTMLElement | null, actor:Actor | null, opening:number):void {
    if(!stage) return;
    stage.dataset.activeActor = actor ?? 'none';
    for (const group of Array.from(stage.querySelectorAll<SVGGElement>('[data-mouth]'))) {
        const width = group.dataset.mouth === actor && Number.isFinite(opening) ? Math.min(1,Math.max(0,opening)) : 0;
        const active = width > .05;
        group.dataset.open = active ? 'true' : 'false';
        group.querySelector('[data-closed]')?.setAttribute('opacity',active ? '0' : '1');
        const open = group.querySelector('[data-open]');
        open?.setAttribute('opacity',active ? '1' : '0');
        open?.setAttribute('ry',(1.2 + 4.4 * width).toFixed(2));
    }
}
