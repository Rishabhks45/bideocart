import type { TimelinePlan } from './dialogue-timeline.js';

const rate = 24_000;
const limit = 30 * 60;

// Decode already-generated takes at one sample rate and lay them out at the
// same cue offsets as the Studio. Only one take is decoded at a time.
export async function projectPcm(plans: TimelinePlan[], getClip: (line: number) => Blob | undefined): Promise<ArrayBuffer> {
    if (!plans.length || plans.some(p => p.duration === null || !p.cues.length))
        throw new Error('Generate every dialogue line before downloading audio.');
    const seconds = plans.reduce((sum, p) => sum + p.duration!, 0);
    if (seconds > limit) throw new Error('Audio export is limited to 30 minutes per project.');
    const bytes = new ArrayBuffer(2 * Math.ceil(seconds * rate));
    const pcm = new DataView(bytes);
    const decoder = new OfflineAudioContext(1, 1, rate);
    let offset = 0;
    for (const plan of plans) {
        for (const cue of plan.cues) {
            const clip = getClip(cue.line);
            if (!clip || cue.start === null || cue.end === null) throw new Error('A generated audio clip is missing.');
            const buffer = await decoder.decodeAudioData(await clip.arrayBuffer());
            const start = Math.round((offset + cue.start) * rate);
            const end = Math.min(bytes.byteLength / 2, Math.round((offset + cue.end) * rate));
            const channels = Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
            for (let i = 0; i < Math.min(buffer.length, end - start); i++) {
                let sample = 0;
                for (const channel of channels) sample += channel[i];
                sample = Math.max(-1, Math.min(1, sample / channels.length));
                pcm.setInt16((start + i) * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
            }
        }
        offset += plan.duration!;
    }
    return bytes;
}

export async function downloadProjectMp3(plans: TimelinePlan[], getClip: (line: number) => Blob | undefined, title: string): Promise<void> {
    const pcm = await projectPcm(plans, getClip);
    const response = await fetch('/api/render/project-mp3', {
        method:'POST', body:pcm, headers:{'content-type':'application/octet-stream'},
        signal:AbortSignal.timeout(90_000),
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/mpeg')) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? 'Start the updated Bideocart local server to download MP3.');
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    const name = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '').slice(0, 90);
    link.download = (name || 'bideocart') + '-audio.mp3';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
