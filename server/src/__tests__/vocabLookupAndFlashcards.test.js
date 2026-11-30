import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config.js';
import { SEED_USER_ID } from '../db/seedData.js';
import { LocalFileStore } from '../db/store.js';
import { buildTutorSystemInstruction } from '../prompts/tutorPrompt.js';
import { createApiRouter } from '../routes/api.js';
import { SessionMemoryService } from '../services/sessionMemory.js';
import { romanizeKorean } from '../services/vocabLookup.js';
async function invokeApp(app, method, url, body) {
    return new Promise((resolve, reject) => {
        const socket = new PassThrough();
        socket.remoteAddress = '127.0.0.1';
        const req = new http.IncomingMessage(socket);
        req.method = method;
        req.url = url;
        req.headers = { 'content-type': 'application/json' };
        if (body !== undefined) {
            const payload = Buffer.from(JSON.stringify(body), 'utf-8');
            req.headers['content-length'] = String(payload.length);
            req.push(payload);
        }
        req.push(null);
        const res = new http.ServerResponse(req);
        const chunks = [];
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);
        res.write = ((chunk, ...args) => {
            if (chunk)
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            return origWrite(chunk, ...args);
        });
        res.end = ((chunk, ...args) => {
            if (chunk && typeof chunk !== 'function') {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            const raw = Buffer.concat(chunks).toString('utf-8');
            try {
                resolve({ status: res.statusCode, json: raw ? JSON.parse(raw) : null });
            }
            catch (e) {
                reject(e);
            }
            return origEnd(chunk, ...args);
        });
        app(req, res, (err) => {
            if (err)
                reject(err);
        });
    });
}
describe('Korean Vocabulary Lookup, Caching & Flashcard SRS Status', () => {
    let app;
    let store;
    let dbFile;
    let prevGeminiKey;
    beforeAll(async () => {
        prevGeminiKey = config.geminiApiKey;
        config.geminiApiKey = '';
        dbFile = path.join(os.tmpdir(), `parlo-vocab-${Date.now()}.json`);
        store = new LocalFileStore(dbFile);
        await store.init();
        await store.seedIfEmpty();
        const sessionMemory = new SessionMemoryService(20, 30);
        app = express();
        app.use(express.json());
        app.use('/api', createApiRouter(store, sessionMemory));
    });
    afterAll(() => {
        config.geminiApiKey = prevGeminiKey;
        if (fs.existsSync(dbFile))
            fs.unlinkSync(dbFile);
    });
    it('romanizes Hangul accurately', () => {
        expect(romanizeKorean('봄날')).toBe('bomnal');
        expect(romanizeKorean('기다리다')).toBe('gidarida');
    });
    it('looks up Korean words via /api/vocab/lookup with lemmatization and caches repeats', async () => {
        const first = await invokeApp(app, 'POST', '/api/vocab/lookup', {
            word: '기다리고!',
            sentence: '봄날처럼 기다리고 있어.',
            targetLanguage: 'Korean',
        });
        expect(first.status).toBe(200);
        expect(first.json.koreanWord).toBe('기다리다');
        expect(first.json.surfaceForm).toBe('기다리고');
        expect(first.json.romanization).toBe('gidarida');
        expect(first.json.wordType).toBe('Verb');
        expect(first.json.englishMeaning).toContain('wait');
        expect(first.json.exampleKorean).toBeTruthy();
        expect(first.json.cached).toBe(false);
        const second = await invokeApp(app, 'POST', '/api/vocab/lookup', {
            word: '기다리고',
            sentence: '봄날처럼 기다리고 있어.',
            targetLanguage: 'Korean',
        });
        expect(second.status).toBe(200);
        expect(second.json.cached).toBe(true);
        const particleLookup = await invokeApp(app, 'GET', '/api/vocab/lookup?word=' + encodeURIComponent('카페에서') + '&lang=Korean');
        expect(particleLookup.status).toBe(200);
        expect(particleLookup.json.koreanWord).toBe('카페');
        expect(particleLookup.json.englishMeaning).toContain('café');
    });
    it('returns language-neutral vocabulary fields without applying Korean romanization to other languages', async () => {
        const result = await invokeApp(app, 'POST', '/api/vocab/lookup', {
            word: '中文',
            sentence: '我喜欢中文。',
            targetLanguage: 'Mandarin',
            nativeLanguage: 'English',
        });
        expect(result.status).toBe(200);
        expect(result.json.targetLanguage).toBe('Mandarin');
        expect(result.json.targetWord).toBe('中文');
        expect(result.json.dictionaryForm).toBe('中文');
        expect(result.json.nativeTranslation).toContain('Mandarin');
        expect(result.json.romanization).toBe('');
        expect(result.json.exampleTarget).toBe('我喜欢中文。');
    });
    it('batch-generates flashcards and updates Known/Learning/Difficult SRS status & Tier 3 reinforcement', async () => {
        await invokeApp(app, 'PATCH', '/api/profile', { targetLanguage: 'Korean' });
        const batch = await invokeApp(app, 'POST', '/api/vocabulary/batch', {
            sessionId: 'sess-korean-1',
            targetLanguage: 'Korean',
            items: [
                {
                    koreanWord: '아이스',
                    romanization: 'aiseu',
                    englishMeaning: 'iced (cold drink)',
                    wordType: 'Noun',
                    exampleKorean: '아이스 아메리카노 한 잔 주세요.',
                    exampleEnglish: 'One iced Americano, please.',
                    source: 'transcript_click',
                    status: 'learning',
                },
            ],
        });
        expect(batch.status).toBe(201);
        expect(batch.json.savedCount).toBe(1);
        const createdId = batch.json.items[0].id;
        expect(batch.json.items[0].sessionId).toBe('sess-korean-1');
        expect(batch.json.items[0].status).toBe('learning');
        // Mark as Difficult -> high-frequency review & prioritized in Tier 3 reinforcement
        const markDifficult = await invokeApp(app, 'PATCH', `/api/vocabulary/${createdId}/status`, {
            status: 'difficult',
        });
        expect(markDifficult.status).toBe(200);
        expect(markDifficult.json.status).toBe('difficult');
        expect(markDifficult.json.intervalDays).toBe(0);
        const dueForTutor = await store.getDueVocabularyForReinforcement(SEED_USER_ID, 3, 'Korean');
        expect(dueForTutor.some((v) => v.koreanWord === '아이스' || v.wordOrPhrase === '아이스')).toBe(true);
        const profile = await store.getProfile(SEED_USER_ID);
        const prompt = buildTutorSystemInstruction({ profile, dueVocabulary: dueForTutor });
        expect(prompt).toContain('difficult');
        // Mark as Known -> increases review interval
        const markKnown = await invokeApp(app, 'PATCH', `/api/vocabulary/${createdId}/status`, {
            status: 'known',
        });
        expect(markKnown.status).toBe(200);
        expect(markKnown.json.status).toBe('known');
        expect(markKnown.json.intervalDays).toBeGreaterThanOrEqual(3);
    });
});
