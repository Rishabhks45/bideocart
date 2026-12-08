export type Actor = 'sudha' | 'chander';
export function actorFor(speaker: string, lane: string): Actor | null {
    if (lane !== 'character') return null;
    const name = speaker.trim().normalize('NFKC').toLowerCase();
    if (/^(sudha|सुधा)$/u.test(name)) return 'sudha';
    if (/^(chander|chandar|chandra|चंदर|चन्दर|चंद्र)$/u.test(name)) return 'chander';
    return null;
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
