import './env.js';
const DEFAULT_FREE_TIER_TEXT_MODELS = 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.8-flash,gemini-3.6-flash,gemma-4-31b-it';
const configuredFreeTierModels = (process.env.GEMINI_FREE_TEXT_MODELS || DEFAULT_FREE_TIER_TEXT_MODELS)
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
export const FREE_TIER_TEXT_MODELS = configuredFreeTierModels.length > 0
    ? configuredFreeTierModels
    : DEFAULT_FREE_TIER_TEXT_MODELS.split(',');
export const GEMINI_LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || 'gemini-3.8-live';
