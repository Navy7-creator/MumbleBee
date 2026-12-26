import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalFileStore } from '../db/store.js';
import { createApiRouter } from '../routes/api.js';
import { SessionMemoryService } from '../services/sessionMemory.js';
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
            // Strip HTTP headers if ServerResponse prepended any into chunks (it writes headers via socket)
            const bodyStr = raw;
            try {
                resolve({ status: res.statusCode, json: bodyStr ? JSON.parse(bodyStr) : null });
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
describe('MumbleBee REST API Integration (In-Process)', () => {
    let app;
    let dbFile;
    beforeAll(async () => {
        dbFile = path.join(os.tmpdir(), `parlo-api-${Date.now()}.json`);
        const store = new LocalFileStore(dbFile);
        await store.init();
        await store.seedIfEmpty();
        const sessionMemory = new SessionMemoryService(20, 30);
        app = express();
        app.use(express.json());
        app.use('/api', createApiRouter(store, sessionMemory));
    });
    afterAll(() => {
        if (fs.existsSync(dbFile))
            fs.unlinkSync(dbFile);
    });
    it('serves the profile when optional Supabase preferences are unavailable', async () => {
        const profile = await invokeApp(app, 'GET', '/api/profile');
        expect(profile.status).toBe(200);
        expect(profile.json.targetLanguage).toBeTruthy();
    });
    it('serves health, seeded A1-A2 lessons, and SRS vocabulary review cycle', async () => {
        const health = await invokeApp(app, 'GET', '/api/health');
        expect(health.status).toBe(200);
        expect(health.json.ok).toBe(true);
        const lessons = await invokeApp(app, 'GET', '/api/lessons');
        expect(lessons.status).toBe(200);
        expect(lessons.json.length).toBeGreaterThanOrEqual(4);
        expect(lessons.json[0].cefrLevel).toBe('A1');
        const dueVocab = await invokeApp(app, 'GET', '/api/vocabulary?dueOnly=true');
        expect(dueVocab.status).toBe(200);
        expect(dueVocab.json.length).toBeGreaterThanOrEqual(3);
        expect(dueVocab.json[0].intervalPreviews).toBeDefined();
        const firstId = dueVocab.json[0].id;
        const reviewed = await invokeApp(app, 'POST', `/api/vocabulary/${firstId}/review`, {
            rating: 'good',
        });
        expect(reviewed.status).toBe(200);
        expect(reviewed.json.reps).toBeGreaterThanOrEqual(1);
        const analytics = await invokeApp(app, 'GET', '/api/analytics');
        expect(analytics.status).toBe(200);
        expect(analytics.json.totalWords).toBeGreaterThan(0);
        expect(analytics.json.sidekickWords).toBeGreaterThan(0);
    });
    it('exposes persisted grammar practice and curriculum state', async () => {
        for (const language of ['Korean', 'Japanese', 'Mandarin', 'Thai', 'Spanish', 'French']) {
            const curriculumList = await invokeApp(app, 'GET', `/api/curriculums?lang=${language}`);
            expect(curriculumList.status).toBe(200);
            const starter = curriculumList.json.find((curriculum) => curriculum.isStarter);
            expect(starter.lessons).toHaveLength(6);
            expect(starter.lessons.map((lesson) => lesson.cefrLevel)).toEqual(['A1', 'A1', 'A2', 'A2', 'B1', 'B2']);
            expect(starter.lessons.map((lesson) => lesson.status)).toEqual([
                'ongoing', 'upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming',
            ]);
        }

        const practice = await invokeApp(app, 'POST', '/api/grammar-progress/practice', {
            targetLanguage: 'Japanese',
            grammarPattern: 'です/ます',
            correct: false,
            userUtterance: 'sample utterance',
        });
        expect(practice.status).toBe(200);
        expect(practice.json.masteryScore).toBeLessThan(0.5);

        const progress = await invokeApp(app, 'GET', '/api/grammar-progress?lang=Japanese');
        expect(progress.status).toBe(200);
        expect(progress.json).toHaveLength(1);
        expect(progress.json[0].grammarPattern).toBe('です/ます');
    });
    it('evaluates placement test and updates CEFR level', async () => {
        const placement = await invokeApp(app, 'GET', '/api/placement');
        expect(placement.status).toBe(200);
        expect(placement.json.questions.length).toBe(6);
        const submit = await invokeApp(app, 'POST', '/api/placement/submit', {
            answers: { 'es-p1': 0, 'es-p2': 1, 'es-p3': 2, 'es-p4': 0, 'es-p5': 99, 'es-p6': 99 },
        });
        expect(submit.status).toBe(200);
        expect(submit.json.score).toBe(4);
        expect(submit.json.assignedLevel).toBe('B1');
    });
    it('supports switching between Korean, French, Mandarin, Japanese, and Thai', async () => {
        for (const [lang, expectedPhrase] of [
            ['Korean', '봄날'],
            ['French', 'à emporter'],
            ['Mandarin', '打包'],
            ['Japanese', 'お持ち帰り'],
            ['Thai', 'กาแฟเย็น'],
        ]) {
            const patchRes = await invokeApp(app, 'PATCH', '/api/profile', { targetLanguage: lang });
            expect(patchRes.status).toBe(200);
            expect(patchRes.json.targetLanguage).toBe(lang);
            const lessonsRes = await invokeApp(app, 'GET', '/api/lessons');
            expect(lessonsRes.status).toBe(200);
            expect(lessonsRes.json.length).toBeGreaterThanOrEqual(2);
            expect(lessonsRes.json[0].targetLanguage).toBe(lang);
            const vocabRes = await invokeApp(app, 'GET', '/api/vocabulary');
            expect(vocabRes.status).toBe(200);
            expect(vocabRes.json.some((v) => v.wordOrPhrase === expectedPhrase)).toBe(true);
            const placementRes = await invokeApp(app, 'GET', '/api/placement');
            expect(placementRes.status).toBe(200);
            expect(placementRes.json.targetLanguage).toBe(lang);
            expect(placementRes.json.questions.length).toBe(6);
        }
    });
});
