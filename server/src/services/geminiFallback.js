import { config } from '../config.js';
import { FREE_TIER_TEXT_MODELS } from '../config/gemini.js';
export class GeminiRateLimitError extends Error {
    constructor() {
        super("You've done plenty for today. Let's pick this back up later—see you soon!");
        this.name = 'GeminiRateLimitError';
    }
}
export function isGeminiRateLimited(error) {
    if (!error || typeof error !== 'object')
        return false;
    const candidate = error;
    if (Number(candidate.status) === 429 || String(candidate.code || '').toUpperCase() === 'RESOURCE_EXHAUSTED') {
        return true;
    }
    const details = `${String(candidate.message || '')} ${JSON.stringify(candidate.error || '')}`;
    return /\b429\b|RESOURCE_EXHAUSTED/i.test(details);
}
/** Rotate through configured free-tier text models after quota responses. */
export async function generateWithFallback(create, primaryModel = config.models.text) {
    const models = [...new Set([primaryModel, ...FREE_TIER_TEXT_MODELS])];
    for (const model of models) {
        try {
            return await create(model);
        }
        catch (error) {
            if (!isGeminiRateLimited(error))
                throw error;
        }
    }
    throw new GeminiRateLimitError();
}
