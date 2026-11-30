import { describe, expect, it } from 'vitest';
import { previewIntervals, scheduleReview } from '../services/srs.js';
describe('SRS Scheduler', () => {
    const baseCard = {
        easeFactor: 2.5,
        intervalDays: 0,
        reps: 0,
        lapses: 0,
        masteryScore: 0.2,
    };
    it('schedules increasing intervals for good and easy ratings', () => {
        const now = new Date('2026-01-01T10:00:00.000Z');
        const step1 = scheduleReview(baseCard, 'good', now);
        expect(step1.intervalDays).toBe(1);
        expect(step1.reps).toBe(1);
        expect(step1.masteryScore).toBeGreaterThan(baseCard.masteryScore);
        const step2 = scheduleReview(step1, 'good', now);
        expect(step2.intervalDays).toBe(4);
        expect(step2.reps).toBe(2);
        const step3 = scheduleReview(step2, 'easy', now);
        expect(step3.intervalDays).toBeGreaterThan(4);
        expect(step3.easeFactor).toBeGreaterThan(2.5);
    });
    it('resets reps and increments lapses on again', () => {
        const now = new Date('2026-01-01T10:00:00.000Z');
        const lapsed = scheduleReview({ easeFactor: 2.5, intervalDays: 7, reps: 4, lapses: 0, masteryScore: 0.7 }, 'again', now);
        expect(lapsed.reps).toBe(0);
        expect(lapsed.lapses).toBe(1);
        expect(lapsed.intervalDays).toBe(0);
        expect(lapsed.masteryScore).toBeLessThan(0.7);
    });
    it('produces human-readable interval previews', () => {
        const previews = previewIntervals(baseCard);
        expect(previews.again).toBe('10 min');
        expect(previews.good).toBe('1 day');
        expect(previews.easy).toBe('3 days');
    });
});
