import { describe, expect, it } from 'vitest';
import { FREE_TIER_TEXT_MODELS } from '../config/gemini.js';
import { generateWithFallback } from '../services/geminiFallback.js';
describe('Gemini text model rotation', () => {
    it('tries each configured model in order after quota responses', async () => {
        const attemptedModels = [];
        const result = await generateWithFallback(async (model) => {
            attemptedModels.push(model);
            if (attemptedModels.length < FREE_TIER_TEXT_MODELS.length) {
                throw { status: 429 };
            }
            return 'success';
        });
        expect(result).toBe('success');
        expect(attemptedModels).toEqual(FREE_TIER_TEXT_MODELS);
    });
    it('does not rotate for non-quota errors', async () => {
        const error = new Error('Invalid request');
        const attemptedModels = [];
        await expect(generateWithFallback(async (model) => {
            attemptedModels.push(model);
            throw error;
        })).rejects.toBe(error);
        expect(attemptedModels).toEqual([FREE_TIER_TEXT_MODELS[0]]);
    });
    it('returns a rate-limit error after every model is exhausted', async () => {
        const attemptedModels = [];
        const request = generateWithFallback(async (model) => {
            attemptedModels.push(model);
            throw { code: 'RESOURCE_EXHAUSTED' };
        });
        await expect(request).rejects.toMatchObject({
            name: 'GeminiRateLimitError',
            message: "You've done plenty for today. Let's pick this back up later—see you soon!",
        });
        expect(attemptedModels).toEqual(FREE_TIER_TEXT_MODELS);
    });
});
