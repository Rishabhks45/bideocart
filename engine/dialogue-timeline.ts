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

export function estimateCueDuration(text: string): number {
    const words = text.trim().split(/\s+/u).filter(Boolean).length;
    return Number(Math.max(2.2, Math.min(12, words * 0.42 + 0.7)).toFixed(2));
}

export interface VisualCueInput extends TimelineInput { text: string }

export function estimateTimeline(input: readonly Omit<VisualCueInput, 'duration'>[]): TimelinePlan {
    return planTimeline(input.map(entry => ({
        line: entry.line,
        lane: entry.lane,
        speaker: entry.speaker,
        duration: estimateCueDuration(entry.text),
    })));
}
