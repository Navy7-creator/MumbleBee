import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LANGUAGE_GUIDE_PACKS, SUPPORTED_GUIDE_LANGUAGES } from '../data/languageGuidePacks/index.js';
import { STARTER_CURRICULUMS, STARTER_LESSONS } from '../db/multiLangSeeds.js';
import { LocalFileStore } from '../db/store.js';
import { createApiRouter } from '../routes/api.js';
import {
    STUDY_GUIDE_DIR,
    getAllStarterGuideDefinitions,
    renderStudyGuideHtml,
} from '../services/studyGuidePdf.js';
import { SessionMemoryService } from '../services/sessionMemory.js';

function invokeRaw(app, method, url) {
    return new Promise((resolve, reject) => {
        const socket = new PassThrough();
        socket.remoteAddress = '127.0.0.1';
        const req = new http.IncomingMessage(socket);
        req.method = method;
        req.url = url;
        req.headers = {};
        req.push(null);

        const res = new http.ServerResponse(req);
        const chunks = [];
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);

        res.write = (chunk, ...args) => {
            if (chunk)
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            return origWrite(chunk, ...args);
        };
        res.end = (chunk, ...args) => {
            if (chunk && typeof chunk !== 'function')
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            resolve({
                status: res.statusCode,
                headers: res.getHeaders(),
                body: Buffer.concat(chunks),
            });
            return origEnd(chunk, ...args);
        };

        app(req, res, (err) => {
            if (err)
                reject(err);
        });
    });
}

describe('Bonus Study Guides (6 languages × master + 36 topics)', () => {
    let app;
    let dbFile;

    beforeAll(async () => {
        dbFile = path.join(os.tmpdir(), `mumblebee-guides-api-${Date.now()}.json`);
        const store = new LocalFileStore(dbFile);
        await store.init();
        await store.seedIfEmpty();
        app = express();
        app.use(express.json());
        app.use('/api', createApiRouter(store, new SessionMemoryService(20, 30)));
    });

    afterAll(() => {
        if (fs.existsSync(dbFile))
            fs.unlinkSync(dbFile);
    });

    it('provides complete language guide packs for all 6 supported languages', () => {
        expect(SUPPORTED_GUIDE_LANGUAGES).toEqual(['Korean', 'Japanese', 'Mandarin', 'Thai', 'Spanish', 'French']);
        for (const lang of SUPPORTED_GUIDE_LANGUAGES) {
            const pack = LANGUAGE_GUIDE_PACKS[lang];
            expect(pack.tutorName).toBeTruthy();
            expect(pack.soundWords.length).toBeGreaterThanOrEqual(5);
            expect(pack.soundRules.length).toBeGreaterThanOrEqual(4);
            expect(pack.extraVocab.length).toBeGreaterThanOrEqual(5);
            expect(pack.reactions.length).toBeGreaterThanOrEqual(8);
            expect(pack.grammarPoints.length).toBeGreaterThanOrEqual(4);
            expect(pack.speechLevels.levels).toHaveLength(3);
            expect(pack.mistakes.length).toBeGreaterThanOrEqual(5);
            expect(pack.extraDialogues.length).toBeGreaterThanOrEqual(2);
        }
    });

    it('renders full 10-chapter study guide HTML with clickable ToC and escaping', () => {
        const html = renderStudyGuideHtml({
            language: 'Korean',
            kind: 'topic',
            topicLesson: {
                ...STARTER_CURRICULUMS.Korean.lessons[0],
                title: 'Cafe <Special>',
                cefrLevel: 'A1',
            },
        });
        expect(html).toContain('Cafe &lt;Special&gt;');
        expect(html).toContain('PRACTISE WITH MINJI');
        expect(html).toContain('href="#ch-1"');
        expect(html).toContain('href="#ch-10"');
        expect(html).toContain('mindmap-svg');
        expect(html).toContain('Answer Key');
        expect(html).toContain('Revision Sheet');
    });

    it('has pre-generated valid PDFs and manifest for all 42 bonus study guides', () => {
        const defs = getAllStarterGuideDefinitions();
        expect(defs).toHaveLength(6 + STARTER_LESSONS.length); // 42

        const manifestPath = path.join(STUDY_GUIDE_DIR, 'manifest.json');
        expect(fs.existsSync(manifestPath)).toBe(true);
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
        expect(manifest.totalGuides).toBe(42);
        expect(manifest.guides).toHaveLength(42);

        for (const def of defs) {
            const pdfPath = path.join(STUDY_GUIDE_DIR, `${def.id}.pdf`);
            expect(fs.existsSync(pdfPath)).toBe(true);
            const buf = fs.readFileSync(pdfPath);
            expect(buf.length).toBeGreaterThan(50_000);
            expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
        }
    });

    it('serves bonus study guide list and PDFs via API routes', async () => {
        const allRes = await invokeRaw(app, 'GET', '/api/study-guides');
        expect(allRes.status).toBe(200);
        const allData = JSON.parse(allRes.body.toString('utf-8'));
        expect(allData.totalGuides).toBe(42);

        const jaRes = await invokeRaw(app, 'GET', '/api/study-guides?lang=Japanese');
        const jaData = JSON.parse(jaRes.body.toString('utf-8'));
        expect(jaData.totalGuides).toBe(7); // 1 master + 6 topics

        const pdfRes = await invokeRaw(app, 'GET', '/api/study-guides/ko-complete-guide/pdf');
        expect(pdfRes.status).toBe(200);
        expect(pdfRes.headers['content-type']).toBe('application/pdf');
        expect(pdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

        const lessonGuideRes = await invokeRaw(app, 'GET', '/api/lessons/fr-a1-starter-1/guide?inline=1');
        expect(lessonGuideRes.status).toBe(200);
        expect(lessonGuideRes.headers['content-disposition']).toContain('inline;');
        expect(lessonGuideRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

        const curListRes = await invokeRaw(app, 'GET', '/api/curriculums?lang=Spanish');
        const curriculums = JSON.parse(curListRes.body.toString('utf-8'));
        const starter = curriculums.find((c) => c.isStarter);
        const curGuideRes = await invokeRaw(app, 'GET', `/api/curriculums/${starter.id}/lessons/${starter.lessons[0].id}/guide`);
        expect(curGuideRes.status).toBe(200);
        expect(curGuideRes.headers['content-type']).toBe('application/pdf');
        expect(curGuideRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

        const missingRes = await invokeRaw(app, 'GET', '/api/study-guides/nope/pdf');
        expect(missingRes.status).toBe(404);
    });
});
