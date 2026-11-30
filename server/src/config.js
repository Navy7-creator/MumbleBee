import './config/env.js';
import { FREE_TIER_TEXT_MODELS, GEMINI_LIVE_MODEL } from './config/gemini.js';
export const config = {
    port: Number(process.env.PORT || 4000),
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    databaseUrl: (process.env.DATABASE_URL || '').trim(),
    redisUrl: (process.env.REDIS_URL || '').trim(),
    upstashRedisRestUrl: (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, ''),
    upstashRedisRestToken: (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim(),
    supabaseUrl: (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    sessionTtlMinutes: Number(process.env.SESSION_TTL_MINUTES || 30),
    models: {
        text: FREE_TIER_TEXT_MODELS[0],
        live: GEMINI_LIVE_MODEL,
        tts: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
        embedding: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
    },
    defaultUserId: '11111111-1111-4111-8111-111111111111',
};
