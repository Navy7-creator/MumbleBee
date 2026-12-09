import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SEED_PROFILE, SEED_USER_ID } from '../db/seedData.js';
import { STARTER_CURRICULUMS, SUPPORTED_CURRICULUM_LANGUAGES } from '../db/multiLangSeeds.js';
import { LocalFileStore } from '../db/store.js';
import { BANNED_BOT_PHRASES, buildTutorSystemInstruction } from '../prompts/tutorPrompt.js';
import { SessionMemoryService } from '../services/sessionMemory.js';
describe('Three-Tier Tutor Memory & Prompt Builder', () => {
    const tempFiles = [];
    afterEach(() => {
        for (const f of tempFiles) {
            if (fs.existsSync(f))
                fs.unlinkSync(f);
        }
    });
    it('keeps tutor replies locked to the selected target language', () => {
        const prompt = buildTutorSystemInstruction({
            profile: { ...SEED_PROFILE, targetLanguage: 'Mandarin' },
        });

        expect(prompt).toContain('Every Tutor reply must be only in Mandarin');
        expect(prompt).toContain('Change languages only when the learner changes the target language in app settings');
        expect(prompt).not.toContain('English fallback');
    });
    it('provides six progressive starter modules and preserves per-language progress', async () => {
        expect(SUPPORTED_CURRICULUM_LANGUAGES).toHaveLength(6);
        for (const language of SUPPORTED_CURRICULUM_LANGUAGES) {
            expect(STARTER_CURRICULUMS[language].lessons).toHaveLength(6);
            expect(STARTER_CURRICULUMS[language].lessons.map((lesson) => lesson.cefrLevel))
                .toEqual(['A1', 'A1', 'A2', 'A2', 'B1', 'B2']);
            expect(STARTER_CURRICULUMS[language].lessons[0].vocabulary[0].exampleTarget).toBeTruthy();
        }

        const dbPath = path.join(os.tmpdir(), `parlo-starter-${Date.now()}.json`);
        tempFiles.push(dbPath);
        const store = new LocalFileStore(dbPath);
        await store.init();
        const korean = await store.ensureStarterCurriculum(SEED_USER_ID, 'Korean');
        await store.updateCurriculumLesson(SEED_USER_ID, korean.id, korean.lessons[0].id, { status: 'completed' });
        const japanese = await store.ensureStarterCurriculum(SEED_USER_ID, 'Japanese');
        const resumedKorean = await store.ensureStarterCurriculum(SEED_USER_ID, 'Korean');

        expect(japanese.lessons).toHaveLength(6);
        expect(japanese.lessons.map((lesson) => lesson.cefrLevel)).toEqual(['A1', 'A1', 'A2', 'A2', 'B1', 'B2']);
        expect(resumedKorean.id).toBe(korean.id);
        expect(resumedKorean.lessons[0].status).toBe('completed');
        expect(resumedKorean.lessons[1].status).toBe('ongoing');
        const koreanVocabulary = await store.listVocabulary(SEED_USER_ID, { targetLanguage: 'Korean' });
        expect(koreanVocabulary.length).toBeGreaterThan(0);
        expect(koreanVocabulary.some((item) => item.exampleTarget && item.exampleEnglish)).toBe(true);

        const personalized = await store.createCurriculum(SEED_USER_ID, {
            targetLanguage: 'Korean',
            interest: 'K-pop interviews',
            title: 'Korean through interviews',
            cefrLevel: 'A1',
            topicLocked: true,
            lessons: [{ title: 'Interview reactions' }],
        });
        expect((await store.getActiveCurriculum(SEED_USER_ID, 'Korean')).id).toBe(personalized.id);
        expect((await store.getCurriculum(SEED_USER_ID, korean.id)).status).toBe('active');
    });
    it('does not resurface known flashcard words in tutor reinforcement', async () => {
        const dbPath = path.join(os.tmpdir(), `parlo-known-vocab-${Date.now()}.json`);
        tempFiles.push(dbPath);
        const store = new LocalFileStore(dbPath);
        await store.init();
        for (const [wordOrPhrase, status] of [
            ['hola', 'known'],
            ['gracias', 'known'],
            ['buenos días', 'learning'],
        ]) {
            await store.upsertVocabulary({
                userId: SEED_USER_ID,
                wordOrPhrase,
                targetLanguage: 'Spanish',
                nativeTranslation: `meaning of ${wordOrPhrase}`,
                sourceType: 'conversation_auto',
                status,
            });
        }
        await store.upsertVocabulary({
            userId: SEED_USER_ID,
            wordOrPhrase: 'hola',
            targetLanguage: 'Spanish',
            nativeTranslation: 'hello',
            sourceType: 'conversation_auto',
            status: 'learning',
        });

        const dueWords = await store.getDueVocabularyForReinforcement(SEED_USER_ID, 3, 'Spanish');
        const knownWords = await store.listVocabulary(SEED_USER_ID, { targetLanguage: 'Spanish', status: 'known' });

        expect(dueWords.map((item) => item.wordOrPhrase)).toEqual(['buenos días']);
        expect(knownWords.map((item) => item.wordOrPhrase)).toContain('hola');
    });
    it('keeps Tier 1 rolling window capped at maxTurns', () => {
        const mem = new SessionMemoryService(15, 30);
        for (let i = 1; i <= 20; i++) {
            mem.appendTurn('sess-1', SEED_USER_ID, {
                role: i % 2 === 0 ? 'tutor' : 'user',
                text: `Turn ${i}`,
                timestamp: new Date().toISOString(),
                modality: 'voice',
            });
        }
        const turns = mem.getTurns('sess-1', SEED_USER_ID);
        expect(turns).toHaveLength(15);
        expect(turns[0].text).toBe('Turn 6');
        expect(turns[14].text).toBe('Turn 20');
    });
    it('isolates same-named sessions by user', async () => {
        const mem = new SessionMemoryService(20, 30);
        mem.appendTurn('shared-session', 'user-one', {
            role: 'user',
            text: 'private turn',
            timestamp: new Date().toISOString(),
            modality: 'text',
        });
        expect(await mem.getTurnsAsync('shared-session', 'user-one')).toHaveLength(1);
        expect(await mem.getTurnsAsync('shared-session', 'user-two')).toHaveLength(0);
    });
    it('persists curriculum progress, grammar mastery, and user-owned workbooks', async () => {
        const dbPath = path.join(os.tmpdir(), `parlo-learning-state-${Date.now()}.json`);
        tempFiles.push(dbPath);
        const store = new LocalFileStore(dbPath);
        await store.init();
        const curriculum = await store.createCurriculum(SEED_USER_ID, {
            targetLanguage: 'Korean',
            interest: 'music',
            title: 'Korean through music',
            cefrLevel: 'A1',
            topicLocked: true,
            lessons: [
                { title: 'Song themes', learningObjectives: ['Describe a theme'] },
                { title: 'Talk about a performance' },
            ],
        });
        expect(curriculum.lessons.map((lesson) => lesson.status)).toEqual(['ongoing', 'upcoming']);
        const progressed = await store.updateCurriculumLesson(SEED_USER_ID, curriculum.id, curriculum.lessons[0].id, {
            status: 'completed',
            completionScore: 90,
        });
        expect(progressed.lessons.map((lesson) => lesson.status)).toEqual(['completed', 'ongoing']);
        const grammar = await store.recordGrammarProgress({
            userId: SEED_USER_ID,
            targetLanguage: 'Korean',
            grammarPattern: 'topic particles',
            correct: false,
            userUtterance: 'sample',
        });
        expect(grammar.masteryScore).toBeLessThan(0.5);
        const workbook = await store.createWorkbook(SEED_USER_ID, {
            curriculumId: curriculum.id,
            title: 'Review',
            workbookContent: { exercises: [] },
        });
        expect(await store.getWorkbook(SEED_USER_ID, workbook.id)).toEqual(workbook);
        expect(await store.getWorkbook('another-user', workbook.id)).toBeNull();
        const restored = new LocalFileStore(dbPath);
        await restored.init();
        expect((await restored.getCurriculum(SEED_USER_ID, curriculum.id)).lessons).toHaveLength(2);
        expect(await restored.listGrammarProgress(SEED_USER_ID, 'Korean')).toHaveLength(1);
        expect(await restored.listWorkbooks(SEED_USER_ID)).toHaveLength(1);
    });
    it('promotes 3+ repeated mistakes in Tier 2/3 to explicit explanation threshold', async () => {
        const dbPath = path.join(os.tmpdir(), `parlo-test-${Date.now()}.json`);
        tempFiles.push(dbPath);
        const store = new LocalFileStore(dbPath);
        await store.init();
        await store.seedIfEmpty();
        // Seed already has ser_vs_estar_location at occurrences=2; one more makes 3!
        const err = await store.recordErrorEvent({
            userId: SEED_USER_ID,
            errorPattern: 'ser_vs_estar_location',
            userUtterance: 'Mi casa es cerca del parque.',
            recastCorrection: 'Mi casa está cerca del parque.',
            grammarNote: 'Use estar for physical location.',
        });
        expect(err.occurrences).toBe(3);
        const profile = await store.getProfile(SEED_USER_ID);
        const dueVocab = await store.getDueVocabularyForReinforcement(SEED_USER_ID, 3);
        const prompt = buildTutorSystemInstruction({ profile, dueVocabulary: dueVocab });
        expect(prompt).toContain('THRESHOLD REACHED (3+ times)');
        expect(prompt).toContain('Contextual Recasting');
        for (const banned of BANNED_BOT_PHRASES.slice(0, 4)) {
            expect(prompt).toContain(banned);
        }
        expect(dueVocab.length).toBeGreaterThan(0);
        expect(prompt).toContain(dueVocab[0].wordOrPhrase);
    });
});
