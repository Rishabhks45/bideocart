export const gapSeconds = 0.15;
export type TimelineLane = 'narrator' | 'character';
export interface TimelineInput { line: number; lane: TimelineLane; speaker: string; duration: number | null; actorId?: string | null }
export interface TimelineCue extends TimelineInput { start: number | null; end: number | null }
export interface TimelinePlan { cues: TimelineCue[]; duration: number | null; pendingCount: number }

export function planTimeline(input: readonly TimelineInput[]): TimelinePlan {
    let cursor: number | null = 0;
    let pendingCount = 0;
    const cues = input.map((entry, index): TimelineCue => {
        const valid = typeof entry.duration === 'number' && Number.isFinite(entry.duration) && entry.duration > 0;
        const duration = valid ? entry.duration : null;
        if (!valid) pendingCount++;
        const start = duration !== null ? cursor : null;
        const end: number | null = start !== null && duration !== null ? start + duration : null;
        cursor = end === null ? null : end + (index + 1 < input.length ? gapSeconds : 0);
        return {...entry, duration, start, end};
    });
    return {cues, duration: input.length ? cursor : null, pendingCount};
}
