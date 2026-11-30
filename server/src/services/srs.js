const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/**
 * SM-2 / FSRS-inspired Spaced Repetition scheduler.
 * Produces deterministic intervals, ease updates, and mastery scores (0..1).
 */
export function scheduleReview(item, rating, now = new Date()) {
    let ease = item.easeFactor || 2.5;
    let interval = item.intervalDays || 0;
    let reps = item.reps || 0;
    let lapses = item.lapses || 0;
    let mastery = item.masteryScore ?? 0.15;
    let nextMs;
    switch (rating) {
        case 'again': {
            reps = 0;
            lapses += 1;
            interval = 0;
            ease = Math.max(1.3, ease - 0.2);
            mastery = Math.max(0.08, mastery - 0.18);
            nextMs = now.getTime() + 10 * MINUTE_MS;
            break;
        }
        case 'hard': {
            reps += 1;
            ease = Math.max(1.3, ease - 0.12);
            interval = reps === 1 ? 0.5 : Math.max(1, Number((interval * 1.2).toFixed(2)));
            mastery = Math.min(1, mastery + 0.08);
            nextMs = now.getTime() + interval * DAY_MS;
            break;
        }
        case 'good': {
            reps += 1;
            if (reps === 1) {
                interval = 1;
            }
            else if (reps === 2) {
                interval = 4;
            }
            else {
                interval = Math.max(1, Math.round(interval * ease));
            }
            mastery = Math.min(1, mastery + 0.15);
            nextMs = now.getTime() + interval * DAY_MS;
            break;
        }
        case 'easy': {
            reps += 1;
            ease = Math.min(3.0, ease + 0.15);
            if (reps === 1) {
                interval = 3;
            }
            else if (reps === 2) {
                interval = 7;
            }
            else {
                interval = Math.max(2, Math.round(interval * ease * 1.3));
            }
            mastery = Math.min(1, mastery + 0.24);
            nextMs = now.getTime() + interval * DAY_MS;
            break;
        }
    }
    return {
        easeFactor: Number(ease.toFixed(2)),
        intervalDays: Number(interval.toFixed(2)),
        reps,
        lapses,
        masteryScore: Number(mastery.toFixed(2)),
        nextReviewAt: new Date(nextMs).toISOString(),
        lastReviewedAt: now.toISOString(),
    };
}
export function formatIntervalLabel(intervalDays, rating) {
    if (rating === 'again')
        return '10 min';
    if (intervalDays < 1)
        return `${Math.max(1, Math.round(intervalDays * 24))} hrs`;
    if (intervalDays === 1)
        return '1 day';
    return `${Math.round(intervalDays)} days`;
}
export function previewIntervals(item, now = new Date()) {
    const ratings = ['again', 'hard', 'good', 'easy'];
    return ratings.reduce((acc, rating) => {
        const updated = scheduleReview(item, rating, now);
        acc[rating] = formatIntervalLabel(updated.intervalDays, rating);
        return acc;
    }, {});
}
