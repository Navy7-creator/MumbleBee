import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STARTER_LESSONS } from '../db/multiLangSeeds.js';
import { LocalFileStore } from '../db/store.js';
import { createApiRouter } from '../routes/api.js';
import {
    LESSON_PDF_DIR,
    buildLessonPdfFilename,
    escapeHtml,
    renderLessonHtml,
} from '../services/lessonPdf.js';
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

describe('Lesson PDF generation & API', () => {
    let app;
    let dbFile;

    beforeAll(async () => {
        dbFile = path.join(os.tmpdir(), `mumblebee-pdf-api-${Date.now()}.json`);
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

    it('escapes HTML safely and renders all lesson sections', () => {
        expect(escapeHtml('<script>alert("x")</script>')).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
        const html = renderLessonHtml({
            targetLanguage: 'Korean',
            cefrLevel: 'A1',
            unitNumber: 1,
            title: 'Test <Lesson>',
            description: 'Ordering food',
            learningObjectives: ['Order politely'],
            vocabulary: [{
                word: '주세요',
                romanization: 'juseyo',
                pronunciationGuide: 'ju-se-yo',
                meaning: 'please give me',
                exampleTarget: '물 한 병 주세요.',
                exampleEnglish: 'A bottle of water, please.',
            }],
            grammarTargets: ['주세요'],
            grammarExplanation: 'Add 주세요 after a noun.',
            culturalNote: 'Keep orders warm and polite.',
            dialogue: [{ speaker: '손님', target: '물 주세요.', translation: 'Water, please.' }],
            exercise: { prompt: 'Order water.', answer: '물 주세요.' },
            conversationMilestones: ['Complete an order'],
        }, { targetLanguage: 'Korean', curriculumTitle: 'Korean Starter Path' });

        expect(html).toContain('Test &lt;Lesson&gt;');
        expect(html).toContain('Learning Objectives');
        expect(html).toContain('Key Vocabulary');
        expect(html).toContain('주세요');
        expect(html).toContain('Grammar Focus');
        expect(html).toContain('Cultural Note');
        expect(html).toContain('Immersion Dialogue');
        expect(html).toContain('Answer Key');
        expect(html).toContain('Conversation Milestones');
    });

    it('builds safe ASCII download filenames', () => {
        expect(buildLessonPdfFilename('French', {
            cefrLevel: 'A1',
            unitNumber: 1,
            title: 'Parisian Café, Boulangerie & Bistro',
        })).toBe('mumblebee-french-a1-unit-1-parisian-cafe-boulangerie-bistro.pdf');
    });

    it('has pre-generated valid PDFs and manifest for all 36 starter curriculum lessons', () => {
        const manifestPath = path.join(LESSON_PDF_DIR, 'manifest.json');
        expect(fs.existsSync(manifestPath)).toBe(true);
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
        expect(manifest.totalLessons).toBe(STARTER_LESSONS.length);
        expect(manifest.lessons).toHaveLength(36);

        for (const lesson of STARTER_LESSONS) {
            const pdfPath = path.join(LESSON_PDF_DIR, `${lesson.id}.pdf`);
            expect(fs.existsSync(pdfPath)).toBe(true);
            const buf = fs.readFileSync(pdfPath);
            expect(buf.length).toBeGreaterThan(10_000);
            expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
        }
    });

    it('serves lesson PDFs via /api/lessons/:id/pdf and /api/curriculums/:id/lessons/:lessonId/pdf', async () => {
        const lessonRes = await invokeRaw(app, 'GET', '/api/lessons/ko-a1-starter-1/pdf');
        expect(lessonRes.status).toBe(200);
        expect(lessonRes.headers['content-type']).toBe('application/pdf');
        expect(lessonRes.headers['content-disposition']).toContain('attachment;');
        expect(lessonRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

        const inlineRes = await invokeRaw(app, 'GET', '/api/lessons/ja-a1-starter-1/pdf?inline=1');
        expect(inlineRes.status).toBe(200);
        expect(inlineRes.headers['content-disposition']).toContain('inline;');

        const listRes = await invokeRaw(app, 'GET', '/api/curriculums?lang=Thai');
        const curriculums = JSON.parse(listRes.body.toString('utf-8'));
        const starter = curriculums.find((c) => c.isStarter);
        const firstLesson = starter.lessons[0];

        const curPdfRes = await invokeRaw(app, 'GET', `/api/curriculums/${starter.id}/lessons/${firstLesson.id}/pdf`);
        expect(curPdfRes.status).toBe(200);
        expect(curPdfRes.headers['content-type']).toBe('application/pdf');
        expect(curPdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

        const missingRes = await invokeRaw(app, 'GET', `/api/curriculums/${starter.id}/lessons/missing-id/pdf`);
        expect(missingRes.status).toBe(404);
    });
});
