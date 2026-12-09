import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config.js';
import { SEED_ERRORS, SEED_LESSONS, SEED_PROFILE, SEED_PROGRESS, SEED_USER_ID, SEED_VOCABULARY, } from './seedData.js';
import { STARTER_CURRICULUMS, SUPPORTED_CURRICULUM_LANGUAGES } from './multiLangSeeds.js';
import { scheduleReview } from '../services/srs.js';
const CEFR_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
function ratingForStatus(status) {
    if (status === 'known')
        return 'easy';
    if (status === 'difficult')
        return 'again';
    return 'good';
}
function statusForRating(rating) {
    if (rating === 'easy')
        return 'known';
    if (rating === 'again')
        return 'difficult';
    return 'learning';
}
function createCurriculumLesson(input, sequenceNumber, status = 'upcoming') {
    const now = new Date().toISOString();
    return {
        id: uuidv4(),
        sequenceNumber,
        title: input.title,
        cefrLevel: input.cefrLevel || null,
        description: input.description || '',
        learningObjectives: input.learningObjectives || [],
        vocabulary: input.vocabulary || [],
        grammarTargets: input.grammarTargets || [],
        conversationMilestones: input.conversationMilestones || [],
        isBonus: Boolean(input.isBonus),
        status,
        completionScore: 0,
        startedAt: status === 'ongoing' ? now : null,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
    };
}
function mapCurriculumLessonRow(row) {
    return {
        id: String(row.id),
        sequenceNumber: Number(row.sequence_number),
        cefrLevel: row.cefr_level || null,
        title: row.title,
        description: row.description,
        learningObjectives: row.learning_objectives || [],
        vocabulary: row.vocabulary || [],
        grammarTargets: row.grammar_targets || [],
        conversationMilestones: row.conversation_milestones || [],
        isBonus: Boolean(row.is_bonus),
        status: row.status,
        completionScore: Number(row.completion_score),
        startedAt: row.started_at ? new Date(row.started_at).toISOString() : null,
        completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
    };
}
function mapCurriculumRow(row, lessons = []) {
    return {
        id: String(row.id),
        userId: String(row.user_id),
        targetLanguage: row.target_language,
        interest: row.interest,
        title: row.title,
        cefrLevel: row.cefr_level,
        status: row.status,
        topicLocked: Boolean(row.topic_locked),
        isBonus: Boolean(row.is_bonus),
        isStarter: Boolean(row.is_starter),
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
        lessons,
    };
}
function mapWorkbookRow(row) {
    return {
        id: String(row.id),
        userId: String(row.user_id),
        curriculumId: row.curriculum_id ? String(row.curriculum_id) : null,
        title: row.title,
        workbookContent: row.workbook_content,
        createdAt: new Date(row.created_at).toISOString(),
    };
}
function resolveVocabFields(input) {
    const normalized = input.wordOrPhrase.trim();
    const isKorean = input.targetLanguage === 'Korean';
    return {
        normalized,
        sessionId: input.sessionId ?? null,
        koreanWord: input.koreanWord || (isKorean ? normalized : ''),
        romanization: input.targetLanguage === 'French' || input.targetLanguage === 'Spanish' ? null : input.romanization || '',
        pronunciationGuide: input.pronunciationGuide || '',
        phoneticNotes: input.phoneticNotes || '',
        pronunciationAudioUrl: input.pronunciationAudioUrl || input.audioUrl || '',
        englishMeaning: input.englishMeaning || input.nativeTranslation,
        wordType: input.wordType || input.partOfSpeech,
        exampleTarget: input.exampleTarget || input.exampleKorean || (isKorean ? input.contextSentence : ''),
        exampleEnglish: input.exampleEnglish || '',
        status: input.status || 'learning',
        source: input.source ||
            (input.sourceType === 'voice_lookup' || input.sourceType === 'vision_lookup'
                ? 'transcript_click'
                : 'conversation_auto'),
    };
}
function prioritizeReinforcement(items, limit) {
    const statusWeight = {
        difficult: 0,
        learning: 1,
        known: 2,
    };
    return [...items]
        .sort((a, b) => {
        const wa = statusWeight[a.status || 'learning'] ?? 1;
        const wb = statusWeight[b.status || 'learning'] ?? 1;
        if (wa !== wb)
            return wa - wb;
        return new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime();
    })
        .slice(0, limit);
}
function buildAnalytics(profile, vocab, lessons, progress) {
    const now = Date.now();
    const sourceBreakdown = {
        voice_lookup: 0,
        vision_lookup: 0,
        conversation_new: 0,
        pronunciation_mistake: 0,
        curriculum: 0,
    };
    let masteredWords = 0;
    let dueWords = 0;
    for (const item of vocab) {
        sourceBreakdown[item.sourceType] = (sourceBreakdown[item.sourceType] || 0) + 1;
        if (item.masteryScore >= 0.75)
            masteredWords += 1;
        if (new Date(item.nextReviewAt).getTime() <= now)
            dueWords += 1;
    }
    const curriculumWords = sourceBreakdown.curriculum;
    const sidekickWords = vocab.length - curriculumWords;
    const lessonIds = new Set(lessons.map((l) => l.id));
    const completedLessons = progress.filter((p) => p.completed && lessonIds.has(p.lessonId)).length;
    const levelIdx = Math.max(0, CEFR_ORDER.indexOf(profile.cefrLevel));
    const levelLessons = lessons.filter((l) => l.cefrLevel === profile.cefrLevel);
    const completedInLevel = levelLessons.filter((l) => progress.some((p) => p.lessonId === l.id && p.completed)).length;
    const cefrProgressPct = Math.min(99, Math.round(((levelIdx * 100) / CEFR_ORDER.length) +
        (levelLessons.length ? (completedInLevel / levelLessons.length) * (100 / CEFR_ORDER.length) : 8) +
        Math.min(12, masteredWords * 2)));
    return {
        streakDays: profile.streakDays,
        totalXp: profile.totalXp,
        cefrLevel: profile.cefrLevel,
        cefrProgressPct,
        totalWords: vocab.length,
        masteredWords,
        dueWords,
        curriculumWords,
        sidekickWords,
        sourceBreakdown,
        skillScores: profile.skillScores,
        completedLessons,
        totalLessons: lessons.length,
    };
}
export class LocalFileStore {
    filePath;
    data;
    constructor(customPath) {
        const __dirname = path.dirname(fileURLToPath(import.meta.url));
        this.filePath = customPath || path.resolve(__dirname, '../../.data/parlo-db.json');
        this.data = {
            profiles: {},
            lessons: [],
            progress: [],
            vocabulary: [],
            errors: [],
            sessionLogs: [],
            curriculums: [],
            curriculumLessons: [],
            grammarProgress: [],
            workbooks: [],
        };
    }
    async init() {
        const dir = path.dirname(this.filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        if (fs.existsSync(this.filePath)) {
            const raw = fs.readFileSync(this.filePath, 'utf-8');
            const loaded = JSON.parse(raw);
            this.data = {
                ...this.data,
                ...loaded,
                curriculums: loaded.curriculums || [],
                curriculumLessons: loaded.curriculumLessons || [],
                grammarProgress: loaded.grammarProgress || [],
                workbooks: loaded.workbooks || [],
            };
        }
    }
    persist() {
        fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
    }
    async seedIfEmpty() {
        let changed = false;
        if (!this.data.profiles[SEED_USER_ID]) {
            this.data.profiles[SEED_USER_ID] = structuredClone(SEED_PROFILE);
            changed = true;
        }
        const existingLessonIds = new Set(this.data.lessons.map((l) => l.id));
        for (const lesson of SEED_LESSONS) {
            if (!existingLessonIds.has(lesson.id)) {
                this.data.lessons.push(structuredClone(lesson));
                changed = true;
            }
        }
        const existingVocabIds = new Set(this.data.vocabulary.map((v) => v.id));
        for (const vocab of SEED_VOCABULARY) {
            if (!existingVocabIds.has(vocab.id)) {
                this.data.vocabulary.push(structuredClone(vocab));
                changed = true;
            }
        }
        if (this.data.progress.length === 0) {
            this.data.progress = structuredClone(SEED_PROGRESS);
            changed = true;
        }
        const existingErrorPatterns = new Set(this.data.errors.map((e) => e.errorPattern));
        for (const err of SEED_ERRORS) {
            if (!existingErrorPatterns.has(err.errorPattern)) {
                this.data.errors.push(structuredClone(err));
                changed = true;
            }
        }
        if (changed)
            this.persist();
    }
    async getProfile(userId) {
        if (!this.data.profiles[userId]) {
            this.data.profiles[userId] = { ...structuredClone(SEED_PROFILE), userId };
            this.persist();
        }
        return {
            ...structuredClone(SEED_PROFILE),
            ...this.data.profiles[userId],
            focusTrack: this.data.profiles[userId].focusTrack || 'Everyday Conversation & Travel',
            tutorName: this.data.profiles[userId].tutorName || '',
            tutorPersonality: this.data.profiles[userId].tutorPersonality || 'warm_encouraging',
            speakingPace: this.data.profiles[userId].speakingPace || 1,
            correctionPreference: this.data.profiles[userId].correctionPreference || 'balanced',
            onboardingComplete: this.data.profiles[userId].onboardingComplete || false,
        };
    }
    async updateProfile(userId, patch) {
        const current = await this.getProfile(userId);
        const nextLang = patch.targetLanguage || current.targetLanguage;
        let weakSpots = patch.weakSpots || current.weakSpots;
        if (patch.targetLanguage && patch.targetLanguage !== current.targetLanguage) {
            const langErrors = this.data.errors
                .filter((e) => e.userId === userId && (e.targetLanguage || 'Spanish') === nextLang)
                .sort((a, b) => b.occurrences - a.occurrences)
                .slice(0, 3);
            weakSpots = langErrors.map((e) => ({
                pattern: e.errorPattern,
                description: e.grammarNote,
                occurrences: e.occurrences,
                lastExample: e.userUtterance,
                correction: e.recastCorrection,
                needsExplicitExplanation: e.occurrences >= 3 && !e.explainedToUser,
            }));
        }
        const updated = {
            ...current,
            ...patch,
            weakSpots,
            userId,
            updatedAt: new Date().toISOString(),
        };
        this.data.profiles[userId] = updated;
        this.persist();
        return updated;
    }
    async listLessons(targetLanguage) {
        const list = targetLanguage
            ? this.data.lessons.filter((l) => (l.targetLanguage || 'Spanish') === targetLanguage)
            : this.data.lessons;
        return [...list].sort((a, b) => a.unitNumber - b.unitNumber);
    }
    async getLesson(lessonId) {
        return this.data.lessons.find((l) => l.id === lessonId) || null;
    }
    async listProgress(userId) {
        return this.data.progress.filter((p) => p.userId === userId);
    }
    async listCurriculums(userId, targetLanguage) {
        return this.data.curriculums
            .filter((curriculum) => curriculum.userId === userId &&
            (!targetLanguage || curriculum.targetLanguage === targetLanguage))
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
            .map((curriculum) => ({
            ...curriculum,
            lessons: this.data.curriculumLessons
                .filter((lesson) => lesson.curriculumId === curriculum.id)
                .sort((a, b) => a.sequenceNumber - b.sequenceNumber),
        }));
    }
    async getCurriculum(userId, curriculumId) {
        return (await this.listCurriculums(userId)).find((curriculum) => curriculum.id === curriculumId) || null;
    }
    async getActiveCurriculum(userId, targetLanguage) {
        const active = (await this.listCurriculums(userId, targetLanguage))
            .filter((curriculum) => curriculum.status === 'active' && !curriculum.isBonus);
        return active.find((curriculum) => !curriculum.isStarter) || active[0] || null;
    }
    async ensureStarterCurriculum(userId, targetLanguage) {
        const starter = STARTER_CURRICULUMS[targetLanguage];
        if (!starter)
            throw new Error(`Unsupported starter curriculum language: ${targetLanguage}`);
        const existing = this.data.curriculums.find((item) => item.userId === userId &&
            item.targetLanguage === targetLanguage && item.isStarter);
        if (existing)
            return this.getCurriculum(userId, existing.id);
        const now = new Date().toISOString();
        const curriculum = {
            id: uuidv4(),
            userId,
            targetLanguage,
            interest: starter.interest,
            title: starter.title,
            cefrLevel: starter.cefrLevel,
            status: 'active',
            topicLocked: starter.topicLocked,
            isBonus: false,
            isStarter: true,
            createdAt: now,
            updatedAt: now,
        };
        this.data.curriculums.push(curriculum);
        starter.lessons.forEach((lesson, index) => {
            this.data.curriculumLessons.push({
                ...createCurriculumLesson({ ...lesson, cefrLevel: lesson.cefrLevel || input.cefrLevel }, index + 1, index === 0 ? 'ongoing' : 'upcoming'),
                curriculumId: curriculum.id,
            });
        });
        for (const lesson of starter.lessons) {
            for (const item of lesson.vocabulary) {
                await this.upsertVocabulary({
                    userId,
                    wordOrPhrase: item.word,
                    targetLanguage,
                    romanization: item.romanization,
                    pronunciationGuide: item.pronunciationGuide,
                    phoneticNotes: item.phoneticNotes,
                    ipa: item.ipa,
                    nativeTranslation: item.meaning,
                    englishMeaning: item.meaning,
                    exampleTarget: item.exampleTarget,
                    exampleEnglish: item.exampleEnglish,
                    contextSentence: item.exampleTarget,
                    sourceType: 'curriculum',
                    status: 'learning',
                });
            }
        }
        this.persist();
        return this.getCurriculum(userId, curriculum.id);
    }
    async createCurriculum(userId, input) {
        const now = new Date().toISOString();
        if (!input.isBonus) {
            for (const curriculum of this.data.curriculums) {
                if (curriculum.userId === userId &&
                    curriculum.targetLanguage === input.targetLanguage &&
                curriculum.status === 'active' &&
                !curriculum.isStarter) {
                    curriculum.status = 'archived';
                    curriculum.updatedAt = now;
                }
            }
        }
        const curriculum = {
            id: uuidv4(),
            userId,
            targetLanguage: input.targetLanguage,
            interest: input.interest,
            title: input.title,
            cefrLevel: input.cefrLevel,
            status: input.isBonus ? 'archived' : 'active',
            topicLocked: input.topicLocked !== false,
            isBonus: Boolean(input.isBonus),
            isStarter: Boolean(input.isStarter),
            createdAt: now,
            updatedAt: now,
        };
        this.data.curriculums.push(curriculum);
        input.lessons.forEach((lesson, index) => {
            this.data.curriculumLessons.push({
                ...createCurriculumLesson({ ...lesson, cefrLevel: lesson.cefrLevel || input.cefrLevel }, index + 1, index === 0 ? 'ongoing' : 'upcoming'),
                curriculumId: curriculum.id,
            });
        });
        this.persist();
        return this.getCurriculum(userId, curriculum.id);
    }
    async appendCurriculumLessons(userId, curriculumId, lessonInputs) {
        const curriculum = this.data.curriculums.find((item) => item.id === curriculumId && item.userId === userId);
        if (!curriculum || curriculum.status !== 'active')
            return null;
        const existing = this.data.curriculumLessons.filter((lesson) => lesson.curriculumId === curriculumId);
        let sequenceNumber = existing.reduce((max, lesson) => Math.max(max, lesson.sequenceNumber), 0);
        for (const lesson of lessonInputs) {
            sequenceNumber += 1;
            this.data.curriculumLessons.push({
                ...createCurriculumLesson({ ...lesson, isBonus: true }, sequenceNumber),
                curriculumId,
            });
        }
        curriculum.updatedAt = new Date().toISOString();
        this.persist();
        return this.getCurriculum(userId, curriculumId);
    }
    async updateCurriculumLesson(userId, curriculumId, lessonId, patch) {
        const curriculum = this.data.curriculums.find((item) => item.id === curriculumId && item.userId === userId);
        const lesson = this.data.curriculumLessons.find((item) => item.id === lessonId && item.curriculumId === curriculumId);
        if (!curriculum || !lesson)
            return null;
        const now = new Date().toISOString();
        lesson.status = patch.status;
        lesson.completionScore = patch.completionScore ?? lesson.completionScore;
        lesson.startedAt = patch.status === 'ongoing' ? lesson.startedAt || now : lesson.startedAt;
        lesson.completedAt = patch.status === 'completed' ? now : null;
        lesson.updatedAt = now;
        if (patch.status === 'ongoing') {
            for (const other of this.data.curriculumLessons) {
                if (other.curriculumId === curriculumId && other.id !== lessonId && other.status === 'ongoing') {
                    other.status = 'upcoming';
                    other.updatedAt = now;
                }
            }
        }
        if ((patch.status === 'completed' || patch.status === 'skipped') &&
            !this.data.curriculumLessons.some((item) => item.curriculumId === curriculumId && item.status === 'ongoing')) {
            const next = this.data.curriculumLessons
                .filter((item) => item.curriculumId === curriculumId && item.status === 'upcoming')
                .sort((a, b) => a.sequenceNumber - b.sequenceNumber)[0];
            if (next) {
                next.status = 'ongoing';
                next.startedAt = now;
                next.updatedAt = now;
            }
        }
        const remaining = this.data.curriculumLessons.some((item) => item.curriculumId === curriculumId &&
            (item.status === 'upcoming' || item.status === 'ongoing'));
        curriculum.status = remaining ? 'active' : 'completed';
        curriculum.updatedAt = now;
        this.persist();
        return this.getCurriculum(userId, curriculumId);
    }
    async listGrammarProgress(userId, targetLanguage) {
        return this.data.grammarProgress
            .filter((item) => item.userId === userId &&
            (!targetLanguage || item.targetLanguage === targetLanguage))
            .sort((a, b) => a.masteryScore - b.masteryScore);
    }
    async recordGrammarProgress(input) {
        const now = new Date().toISOString();
        let progress = this.data.grammarProgress.find((item) => item.userId === input.userId &&
            item.targetLanguage === input.targetLanguage &&
            item.grammarPattern === input.grammarPattern);
        if (!progress) {
            progress = {
                id: uuidv4(),
                userId: input.userId,
                targetLanguage: input.targetLanguage,
                grammarPattern: input.grammarPattern,
                masteryScore: 0.5,
                occurrences: 0,
                correctAttempts: 0,
                totalAttempts: 0,
            };
            this.data.grammarProgress.push(progress);
        }
        progress.totalAttempts += 1;
        if (input.correct)
            progress.correctAttempts += 1;
        else
            progress.occurrences += 1;
        progress.masteryScore = Math.min(1, Math.max(0, (progress.correctAttempts + 1) / (progress.totalAttempts + 2)));
        progress.lastUserUtterance = input.userUtterance || progress.lastUserUtterance || '';
        progress.recastCorrection = input.recastCorrection || progress.recastCorrection || '';
        progress.grammarNote = input.grammarNote || progress.grammarNote || '';
        progress.lastPracticedAt = now;
        progress.updatedAt = now;
        this.persist();
        return progress;
    }
    async listWorkbooks(userId) {
        return this.data.workbooks
            .filter((workbook) => workbook.userId === userId)
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    async createWorkbook(userId, input) {
        const workbook = {
            id: uuidv4(),
            userId,
            curriculumId: input.curriculumId || null,
            title: input.title,
            workbookContent: input.workbookContent,
            createdAt: new Date().toISOString(),
        };
        this.data.workbooks.unshift(workbook);
        this.persist();
        return workbook;
    }
    async getWorkbook(userId, workbookId) {
        return this.data.workbooks.find((workbook) => workbook.userId === userId && workbook.id === workbookId) || null;
    }
    async markLessonComplete(userId, lessonId, score) {
        const now = new Date().toISOString();
        const existingIdx = this.data.progress.findIndex((p) => p.userId === userId && p.lessonId === lessonId);
        const record = {
            userId,
            lessonId,
            completed: true,
            score,
            completedAt: now,
        };
        if (existingIdx >= 0) {
            this.data.progress[existingIdx] = record;
        }
        else {
            this.data.progress.push(record);
        }
        const lesson = await this.getLesson(lessonId);
        if (lesson) {
            for (const v of lesson.vocabItems) {
                await this.upsertVocabulary({
                    userId,
                    wordOrPhrase: v.wordOrPhrase,
                    targetLanguage: (await this.getProfile(userId)).targetLanguage,
                    nativeTranslation: v.nativeTranslation,
                    ipa: v.ipa,
                    partOfSpeech: v.partOfSpeech,
                    contextSentence: v.contextSentence,
                    sourceType: 'curriculum',
                });
            }
        }
        const profile = await this.getProfile(userId);
        profile.totalXp += Math.max(25, Math.round(score / 2));
        profile.skillScores.reading = Math.min(100, profile.skillScores.reading + 2);
        profile.skillScores.speaking = Math.min(100, profile.skillScores.speaking + 2);
        this.persist();
        return record;
    }
    async listVocabulary(userId, opts) {
        const now = Date.now();
        let items = this.data.vocabulary.filter((v) => v.userId === userId);
        if (opts?.targetLanguage) {
            items = items.filter((v) => v.targetLanguage === opts.targetLanguage);
        }
        if (opts?.dueOnly) {
            items = items.filter((v) => new Date(v.nextReviewAt).getTime() <= now);
        }
        if (opts?.sourceType) {
            items = items.filter((v) => v.sourceType === opts.sourceType);
        }
        if (opts?.status) {
            items = items.filter((v) => (v.status || 'learning') === opts.status);
        }
        items.sort((a, b) => new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime());
        if (opts?.limit)
            items = items.slice(0, opts.limit);
        return items;
    }
    async getDueVocabularyForReinforcement(userId, limit = 3, targetLanguage) {
        const all = await this.listVocabulary(userId, { targetLanguage });
        const now = Date.now();
        // Keep known words available in flashcards without resurfacing them in conversation.
        const difficult = all.filter((d) => d.status === 'difficult');
        const dueActive = all.filter((d) => d.status !== 'known' && d.status !== 'difficult' && new Date(d.nextReviewAt).getTime() <= now);
        const remainingActive = all.filter((d) => d.status !== 'known');
        const seen = new Set();
        const pool = [];
        for (const list of [difficult, dueActive, remainingActive]) {
            for (const item of list) {
                if (!seen.has(item.id)) {
                    pool.push(item);
                    seen.add(item.id);
                }
            }
            if (pool.length >= limit)
                break;
        }
        return prioritizeReinforcement(pool, limit);
    }
    async upsertVocabulary(input) {
        const f = resolveVocabFields(input);
        const existingIdx = this.data.vocabulary.findIndex((v) => v.userId === input.userId && v.wordOrPhrase.toLowerCase() === f.normalized.toLowerCase());
        const now = new Date().toISOString();
        if (existingIdx >= 0) {
            const existing = this.data.vocabulary[existingIdx];
            const updated = {
                ...existing,
                sessionId: f.sessionId ?? existing.sessionId ?? null,
                koreanWord: f.koreanWord || existing.koreanWord || '',
                romanization: f.romanization === null ? null : f.romanization || existing.romanization || null,
                pronunciationGuide: f.pronunciationGuide || existing.pronunciationGuide || '',
                phoneticNotes: f.phoneticNotes || existing.phoneticNotes || '',
                nativeTranslation: input.nativeTranslation || existing.nativeTranslation,
                englishMeaning: f.englishMeaning || existing.englishMeaning || existing.nativeTranslation,
                ipa: input.ipa || existing.ipa,
                partOfSpeech: input.partOfSpeech || existing.partOfSpeech,
                wordType: f.wordType || existing.wordType || existing.partOfSpeech,
                contextSentence: input.contextSentence || existing.contextSentence,
                exampleTarget: f.exampleTarget || existing.exampleTarget || existing.exampleKorean || '',
                exampleKorean: f.exampleTarget || existing.exampleKorean || '',
                exampleEnglish: f.exampleEnglish || existing.exampleEnglish || '',
                audioUrl: input.audioUrl || existing.audioUrl,
                pronunciationAudioUrl: f.pronunciationAudioUrl || existing.pronunciationAudioUrl || existing.audioUrl,
                status: existing.status || input.status || 'learning',
                source: input.source || existing.source || 'conversation_auto',
            };
            this.data.vocabulary[existingIdx] = updated;
            this.persist();
            return updated;
        }
        const created = {
            id: uuidv4(),
            userId: input.userId,
            sessionId: f.sessionId,
            wordOrPhrase: f.normalized,
            koreanWord: f.koreanWord,
            romanization: f.romanization,
            pronunciationGuide: f.pronunciationGuide,
            phoneticNotes: f.phoneticNotes,
            targetLanguage: input.targetLanguage,
            nativeTranslation: input.nativeTranslation,
            englishMeaning: f.englishMeaning,
            ipa: input.ipa,
            partOfSpeech: input.partOfSpeech,
            wordType: f.wordType,
            contextSentence: input.contextSentence,
            exampleTarget: f.exampleTarget,
            exampleKorean: f.exampleTarget,
            exampleEnglish: f.exampleEnglish,
            audioUrl: input.audioUrl || f.pronunciationAudioUrl || '',
            pronunciationAudioUrl: f.pronunciationAudioUrl,
            sourceType: input.sourceType,
            source: f.source,
            status: f.status,
            masteryScore: input.sourceType === 'pronunciation_mistake' || f.status === 'difficult' ? 0.12 : 0.2,
            easeFactor: 2.5,
            intervalDays: 0,
            reps: 0,
            lapses: 0,
            nextReviewAt: now,
            lastReviewedAt: null,
            createdAt: now,
        };
        this.data.vocabulary.unshift(created);
        this.persist();
        return created;
    }
    async reviewVocabulary(userId, vocabId, rating) {
        const idx = this.data.vocabulary.findIndex((v) => v.userId === userId && v.id === vocabId);
        if (idx < 0)
            return null;
        const item = this.data.vocabulary[idx];
        const schedule = scheduleReview(item, rating);
        const updated = { ...item, ...schedule, status: statusForRating(rating) };
        this.data.vocabulary[idx] = updated;
        const profile = await this.getProfile(userId);
        profile.totalXp += rating === 'again' ? 4 : 10;
        this.persist();
        return updated;
    }
    async updateVocabularyStatus(userId, vocabId, status) {
        const idx = this.data.vocabulary.findIndex((v) => v.userId === userId && v.id === vocabId);
        if (idx < 0)
            return null;
        const item = this.data.vocabulary[idx];
        const rating = ratingForStatus(status);
        const schedule = scheduleReview(item, rating);
        const updated = { ...item, ...schedule, status };
        this.data.vocabulary[idx] = updated;
        const profile = await this.getProfile(userId);
        profile.totalXp += status === 'difficult' ? 4 : 10;
        this.persist();
        return updated;
    }
    async recordErrorEvent(input) {
        const now = new Date().toISOString();
        const profile = await this.getProfile(input.userId);
        const activeLang = input.targetLanguage || profile.targetLanguage;
        const idx = this.data.errors.findIndex((e) => e.userId === input.userId && e.errorPattern === input.errorPattern);
        let record;
        if (idx >= 0) {
            const prev = this.data.errors[idx];
            record = {
                ...prev,
                targetLanguage: activeLang,
                userUtterance: input.userUtterance,
                recastCorrection: input.recastCorrection,
                grammarNote: input.grammarNote || prev.grammarNote,
                occurrences: prev.occurrences + 1,
                updatedAt: now,
            };
            this.data.errors[idx] = record;
        }
        else {
            record = {
                id: uuidv4(),
                userId: input.userId,
                targetLanguage: activeLang,
                errorPattern: input.errorPattern,
                userUtterance: input.userUtterance,
                recastCorrection: input.recastCorrection,
                grammarNote: input.grammarNote,
                occurrences: 1,
                explainedToUser: false,
                updatedAt: now,
            };
            this.data.errors.push(record);
        }
        await this.recordGrammarProgress({
            userId: input.userId,
            targetLanguage: activeLang,
            grammarPattern: input.errorPattern,
            userUtterance: input.userUtterance,
            recastCorrection: input.recastCorrection,
            grammarNote: input.grammarNote,
            correct: false,
        });
        // Sync top 3 weak spots into Tier 3 Learner Profile for active language
        const sortedErrors = [...this.data.errors]
            .filter((e) => e.userId === input.userId && (e.targetLanguage || 'Spanish') === profile.targetLanguage)
            .sort((a, b) => b.occurrences - a.occurrences)
            .slice(0, 3);
        profile.weakSpots = sortedErrors.map((e) => ({
            pattern: e.errorPattern,
            description: e.grammarNote,
            occurrences: e.occurrences,
            lastExample: e.userUtterance,
            correction: e.recastCorrection,
            needsExplicitExplanation: e.occurrences >= 3 && !e.explainedToUser,
        }));
        profile.updatedAt = now;
        this.persist();
        return record;
    }
    async listErrorEvents(userId, targetLanguage) {
        return this.data.errors
            .filter((e) => e.userId === userId && (!targetLanguage || (e.targetLanguage || 'Spanish') === targetLanguage))
            .sort((a, b) => b.occurrences - a.occurrences);
    }
    async markErrorExplained(userId, errorPattern) {
        const err = this.data.errors.find((e) => e.userId === userId && e.errorPattern === errorPattern);
        if (err) {
            err.explainedToUser = true;
            const profile = await this.getProfile(userId);
            profile.weakSpots = profile.weakSpots.map((w) => w.pattern === errorPattern ? { ...w, needsExplicitExplanation: false } : w);
            this.persist();
        }
    }
    async logSession(userId, lessonId, mode, turnCount, extractedVocabCount) {
        this.data.sessionLogs.push({
            id: uuidv4(),
            userId,
            lessonId,
            mode,
            turnCount,
            extractedVocabCount,
            createdAt: new Date().toISOString(),
        });
        const profile = await this.getProfile(userId);
        profile.totalXp += turnCount * 3 + extractedVocabCount * 5;
        profile.skillScores.listening = Math.min(100, profile.skillScores.listening + 1);
        profile.skillScores.speaking = Math.min(100, profile.skillScores.speaking + 1);
        this.persist();
    }
    async getAnalytics(userId) {
        const profile = await this.getProfile(userId);
        const [vocab, lessons, progress] = await Promise.all([
            this.listVocabulary(userId, { targetLanguage: profile.targetLanguage }),
            this.listLessons(profile.targetLanguage),
            this.listProgress(userId),
        ]);
        return buildAnalytics(profile, vocab, lessons, progress);
    }
}
export class PostgresStore {
    pool;
    constructor(databaseUrl) {
        this.pool = new Pool({ connectionString: databaseUrl });
    }
    async init() {
        const __dirname = path.dirname(fileURLToPath(import.meta.url));
        const schemaPath = path.resolve(__dirname, '../../db/schema.sql');
        const sql = fs.readFileSync(schemaPath, 'utf-8');
        await this.pool.query(sql);
    }
    async seedIfEmpty() {
        await this.pool.query(`INSERT INTO users (id, email, display_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO NOTHING`, [SEED_USER_ID, SEED_PROFILE.email, SEED_PROFILE.displayName]);
        await this.pool.query(`INSERT INTO learner_profiles (
        user_id, native_language, target_language, cefr_level, interests, goals,
        weak_spots, skill_scores, streak_days, total_xp, summary_text, correction_preference
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (user_id) DO NOTHING`, [
            SEED_USER_ID,
            SEED_PROFILE.nativeLanguage,
            SEED_PROFILE.targetLanguage,
            SEED_PROFILE.cefrLevel,
            JSON.stringify(SEED_PROFILE.interests),
            JSON.stringify(SEED_PROFILE.goals),
            JSON.stringify(SEED_PROFILE.weakSpots),
            JSON.stringify(SEED_PROFILE.skillScores),
            SEED_PROFILE.streakDays,
            SEED_PROFILE.totalXp,
            SEED_PROFILE.summaryText,
            SEED_PROFILE.correctionPreference,
        ]);
        for (const lesson of SEED_LESSONS) {
            await this.pool.query(`INSERT INTO cefr_lessons (
          id, unit_number, target_language, cefr_level, title, theme, duration_minutes, description,
          grammar_notes, cultural_notes, dialogue, exercises, vocab_items
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO NOTHING`, [
                lesson.id,
                lesson.unitNumber,
                lesson.targetLanguage || 'Spanish',
                lesson.cefrLevel,
                lesson.title,
                lesson.theme,
                lesson.durationMinutes,
                lesson.description,
                JSON.stringify(lesson.grammarNotes),
                JSON.stringify(lesson.culturalNotes),
                JSON.stringify(lesson.dialogue),
                JSON.stringify(lesson.exercises),
                JSON.stringify(lesson.vocabItems),
            ]);
        }
        for (const v of SEED_VOCABULARY) {
            await this.pool.query(`INSERT INTO vocabulary_bank (
          id, user_id, session_id, word_or_phrase, korean_word, romanization, pronunciation_guide, phonetic_notes,
          target_language, native_translation, english_meaning, ipa,
          part_of_speech, word_type, context_sentence, example_korean, example_target, example_english,
          audio_url, pronunciation_audio_url, source_type, source, status, mastery_score,
          ease_factor, interval_days, reps, lapses, next_review_at, last_reviewed_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30)
        ON CONFLICT (user_id, word_or_phrase) DO NOTHING`, [
                v.id,
                v.userId,
                v.sessionId || null,
                v.wordOrPhrase,
                v.koreanWord || (v.targetLanguage === 'Korean' ? v.wordOrPhrase : ''),
                v.romanization ?? null,
                v.pronunciationGuide || '',
                v.phoneticNotes || '',
                v.targetLanguage,
                v.nativeTranslation,
                v.englishMeaning || v.nativeTranslation,
                v.ipa,
                v.partOfSpeech,
                v.wordType || v.partOfSpeech,
                v.contextSentence,
                v.exampleKorean || (v.targetLanguage === 'Korean' ? v.contextSentence : ''),
                v.exampleTarget || v.exampleKorean || '',
                v.exampleEnglish || '',
                v.audioUrl,
                v.pronunciationAudioUrl || v.audioUrl || '',
                v.sourceType,
                v.source || 'conversation_auto',
                v.status || 'learning',
                v.masteryScore,
                v.easeFactor,
                v.intervalDays,
                v.reps,
                v.lapses,
                v.nextReviewAt,
                v.lastReviewedAt,
            ]);
        }
        for (const p of SEED_PROGRESS) {
            await this.pool.query(`INSERT INTO user_lesson_progress (user_id, lesson_id, completed, score, completed_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (user_id, lesson_id) DO NOTHING`, [p.userId, p.lessonId, p.completed, p.score, p.completedAt]);
        }
        for (const e of SEED_ERRORS) {
            await this.pool.query(`INSERT INTO error_events (
          id, user_id, target_language, error_pattern, user_utterance, recast_correction, grammar_note, occurrences, explained_to_user
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (user_id, error_pattern) DO NOTHING`, [
                e.id,
                e.userId,
                e.targetLanguage || 'Spanish',
                e.errorPattern,
                e.userUtterance,
                e.recastCorrection,
                e.grammarNote,
                e.occurrences,
                e.explainedToUser,
            ]);
        }
    }
    async getProfile(userId) {
        const res = await this.pool.query(`SELECT u.id AS user_id, u.display_name, u.email, lp.*
       FROM users u
       JOIN learner_profiles lp ON lp.user_id = u.id
       WHERE u.id = $1`, [userId]);
        if (res.rows.length === 0) {
            await this.seedIfEmpty();
            return this.getProfile(userId);
        }
        const r = res.rows[0];
        return {
            userId: r.user_id,
            displayName: r.display_name,
            email: r.email,
            nativeLanguage: r.native_language,
            targetLanguage: r.target_language,
            focusTrack: r.focus_track || 'Everyday Conversation & Travel',
            tutorName: r.tutor_name || '',
            tutorPersonality: r.tutor_personality || 'warm_encouraging',
            speakingPace: r.speaking_pace || 1,
            correctionPreference: r.correction_preference || 'balanced',
            onboardingComplete: Boolean(r.onboarding_complete),
            cefrLevel: r.cefr_level,
            interests: r.interests || [],
            goals: r.goals || [],
            weakSpots: r.weak_spots || [],
            skillScores: r.skill_scores,
            streakDays: r.streak_days,
            lastActiveDate: String(r.last_active_date),
            totalXp: r.total_xp,
            summaryText: r.summary_text || '',
            updatedAt: new Date(r.updated_at).toISOString(),
        };
    }
    async updateProfile(userId, patch) {
        const current = await this.getProfile(userId);
        const merged = { ...current, ...patch };
        if (patch.targetLanguage && patch.targetLanguage !== current.targetLanguage && !patch.weakSpots) {
            const langErrors = await this.pool.query('SELECT * FROM error_events WHERE user_id = $1 AND target_language = $2 ORDER BY occurrences DESC LIMIT 3', [userId, patch.targetLanguage]);
            merged.weakSpots = langErrors.rows.map((e) => ({
                pattern: e.error_pattern,
                description: e.grammar_note,
                occurrences: e.occurrences,
                lastExample: e.user_utterance,
                correction: e.recast_correction,
                needsExplicitExplanation: e.occurrences >= 3 && !e.explained_to_user,
            }));
        }
        await this.pool.query(`UPDATE learner_profiles
       SET native_language = $2,
           target_language = $3,
           focus_track = $4,
           tutor_name = $5,
           tutor_personality = $6,
           speaking_pace = $7,
           correction_preference = $8,
           onboarding_complete = $9,
           cefr_level = $10,
           interests = $11,
           goals = $12,
           weak_spots = $13,
           skill_scores = $14,
           streak_days = $15,
           total_xp = $16,
           summary_text = $17,
           updated_at = NOW()
       WHERE user_id = $1`, [
            userId,
            merged.nativeLanguage,
            merged.targetLanguage,
            merged.focusTrack,
            merged.tutorName,
            merged.tutorPersonality,
            merged.speakingPace,
            merged.correctionPreference,
            merged.onboardingComplete,
            merged.cefrLevel,
            JSON.stringify(merged.interests),
            JSON.stringify(merged.goals),
            JSON.stringify(merged.weakSpots),
            JSON.stringify(merged.skillScores),
            merged.streakDays,
            merged.totalXp,
            merged.summaryText,
        ]);
        return this.getProfile(userId);
    }
    async listLessons(targetLanguage) {
        const res = targetLanguage
            ? await this.pool.query('SELECT * FROM cefr_lessons WHERE target_language = $1 ORDER BY unit_number ASC', [targetLanguage])
            : await this.pool.query('SELECT * FROM cefr_lessons ORDER BY unit_number ASC');
        return res.rows.map((r) => ({
            id: r.id,
            unitNumber: r.unit_number,
            targetLanguage: r.target_language || 'Spanish',
            cefrLevel: r.cefr_level,
            title: r.title,
            theme: r.theme,
            durationMinutes: r.duration_minutes,
            description: r.description,
            grammarNotes: r.grammar_notes,
            culturalNotes: r.cultural_notes,
            dialogue: r.dialogue,
            exercises: r.exercises,
            vocabItems: r.vocab_items,
        }));
    }
    async getLesson(lessonId) {
        const res = await this.pool.query('SELECT * FROM cefr_lessons WHERE id = $1', [lessonId]);
        if (res.rows.length === 0)
            return null;
        const r = res.rows[0];
        return {
            id: r.id,
            unitNumber: r.unit_number,
            targetLanguage: r.target_language || 'Spanish',
            cefrLevel: r.cefr_level,
            title: r.title,
            theme: r.theme,
            durationMinutes: r.duration_minutes,
            description: r.description,
            grammarNotes: r.grammar_notes,
            culturalNotes: r.cultural_notes,
            dialogue: r.dialogue,
            exercises: r.exercises,
            vocabItems: r.vocab_items,
        };
    }
    async listProgress(userId) {
        const res = await this.pool.query('SELECT * FROM user_lesson_progress WHERE user_id = $1', [userId]);
        return res.rows.map((r) => ({
            userId: r.user_id,
            lessonId: r.lesson_id,
            completed: r.completed,
            score: r.score,
            completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
        }));
    }
    async listCurriculums(userId, targetLanguage) {
        const params = [userId];
        let languageClause = '';
        if (targetLanguage) {
            params.push(targetLanguage);
            languageClause = ' AND target_language = $2';
        }
        const curricula = await this.pool.query(`SELECT * FROM user_curriculums
       WHERE user_id = $1${languageClause}
       ORDER BY updated_at DESC`, params);
        if (curricula.rows.length === 0)
            return [];
        const ids = curricula.rows.map((row) => row.id);
        const lessonRows = await this.pool.query(`SELECT * FROM curriculum_lessons
       WHERE curriculum_id = ANY($1::uuid[])
       ORDER BY sequence_number ASC`, [ids]);
        const lessonsByCurriculum = new Map();
        for (const row of lessonRows.rows) {
            const key = String(row.curriculum_id);
            const lessons = lessonsByCurriculum.get(key) || [];
            lessons.push(mapCurriculumLessonRow(row));
            lessonsByCurriculum.set(key, lessons);
        }
        return curricula.rows.map((row) => mapCurriculumRow(row, lessonsByCurriculum.get(String(row.id)) || []));
    }
    async getCurriculum(userId, curriculumId) {
        return (await this.listCurriculums(userId)).find((curriculum) => curriculum.id === curriculumId) || null;
    }
    async getActiveCurriculum(userId, targetLanguage) {
        const active = (await this.listCurriculums(userId, targetLanguage))
            .filter((curriculum) => curriculum.status === 'active' && !curriculum.isBonus);
        return active.find((curriculum) => !curriculum.isStarter) || active[0] || null;
    }
    async ensureStarterCurriculum(userId, targetLanguage) {
        const starter = STARTER_CURRICULUMS[targetLanguage];
        if (!starter || !SUPPORTED_CURRICULUM_LANGUAGES.includes(targetLanguage))
            throw new Error(`Unsupported starter curriculum language: ${targetLanguage}`);
        const connection = await this.pool.connect();
        let curriculumId;
        let created = false;
        try {
            await connection.query('BEGIN');
            const inserted = await connection.query(`INSERT INTO user_curriculums (
              user_id, target_language, interest, title, cefr_level, topic_locked, is_bonus, is_starter, status
            ) VALUES ($1,$2,$3,$4,$5,$6,FALSE,TRUE,'active')
            ON CONFLICT (user_id, target_language) WHERE is_starter = TRUE DO NOTHING
            RETURNING id`, [
                userId,
                targetLanguage,
                starter.interest,
                starter.title,
                starter.cefrLevel,
                starter.topicLocked,
            ]);
            if (inserted.rows.length > 0) {
                curriculumId = inserted.rows[0].id;
                created = true;
                for (const [index, lesson] of starter.lessons.entries()) {
                    await connection.query(`INSERT INTO curriculum_lessons (
                curriculum_id, sequence_number, cefr_level, title, description, learning_objectives, vocabulary,
                grammar_targets, conversation_milestones, status, started_at
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $10 = 'ongoing' THEN NOW() ELSE NULL END)`, [
                        curriculumId,
                        index + 1,
                        lesson.cefrLevel,
                        lesson.title,
                        lesson.description,
                        JSON.stringify(lesson.learningObjectives),
                        JSON.stringify(lesson.vocabulary),
                        JSON.stringify(lesson.grammarTargets),
                        JSON.stringify(lesson.conversationMilestones),
                        index === 0 ? 'ongoing' : 'upcoming',
                    ]);
                }
            }
            else {
                const existing = await connection.query(`SELECT id FROM user_curriculums
           WHERE user_id = $1 AND target_language = $2 AND is_starter = TRUE`, [userId, targetLanguage]);
                curriculumId = existing.rows[0]?.id;
                if (!curriculumId)
                    throw new Error(`Starter curriculum conflict without existing row for ${targetLanguage}`);
            }
            await connection.query('COMMIT');
        }
        catch (error) {
            await connection.query('ROLLBACK');
            throw error;
        }
        finally {
            connection.release();
        }
        if (created) {
            for (const lesson of starter.lessons) {
                for (const item of lesson.vocabulary) {
                    await this.upsertVocabulary({
                        userId,
                        wordOrPhrase: item.word,
                        targetLanguage,
                        romanization: item.romanization,
                        pronunciationGuide: item.pronunciationGuide,
                        phoneticNotes: item.phoneticNotes,
                        ipa: item.ipa,
                        nativeTranslation: item.meaning,
                        englishMeaning: item.meaning,
                        exampleTarget: item.exampleTarget,
                        exampleEnglish: item.exampleEnglish,
                        contextSentence: item.exampleTarget,
                        sourceType: 'curriculum',
                        status: 'learning',
                    });
                }
            }
        }
        return this.getCurriculum(userId, curriculumId);
    }
    async createCurriculum(userId, input) {
        const connection = await this.pool.connect();
        try {
            await connection.query('BEGIN');
            if (!input.isBonus) {
                await connection.query(`UPDATE user_curriculums SET status = 'archived', updated_at = NOW()
           WHERE user_id = $1 AND target_language = $2 AND status = 'active'
             AND is_starter = FALSE`, [
                    userId,
                    input.targetLanguage,
                ]);
            }
            const result = await connection.query(`INSERT INTO user_curriculums (
              user_id, target_language, interest, title, cefr_level, topic_locked, is_bonus, is_starter, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE,$8) RETURNING *`, [
                userId,
                input.targetLanguage,
                input.interest,
                input.title,
                input.cefrLevel,
                input.topicLocked !== false,
                Boolean(input.isBonus),
                input.isBonus ? 'archived' : 'active',
            ]);
            const curriculum = result.rows[0];
            for (const [index, lesson] of input.lessons.entries()) {
                await connection.query(`INSERT INTO curriculum_lessons (
            curriculum_id, sequence_number, cefr_level, title, description, learning_objectives, vocabulary,
            grammar_targets, conversation_milestones, status, started_at, is_bonus
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $10 = 'ongoing' THEN NOW() ELSE NULL END,$11)`, [
                    curriculum.id,
                    index + 1,
                    lesson.cefrLevel || input.cefrLevel,
                    lesson.title,
                    lesson.description || '',
                    JSON.stringify(lesson.learningObjectives || []),
                    JSON.stringify(lesson.vocabulary || []),
                    JSON.stringify(lesson.grammarTargets || []),
                    JSON.stringify(lesson.conversationMilestones || []),
                    index === 0 ? 'ongoing' : 'upcoming',
                    Boolean(input.isBonus),
                ]);
            }
            await connection.query('COMMIT');
            return this.getCurriculum(userId, curriculum.id);
        }
        catch (error) {
            await connection.query('ROLLBACK');
            throw error;
        }
        finally {
            connection.release();
        }
    }
    async appendCurriculumLessons(userId, curriculumId, lessonInputs) {
        const connection = await this.pool.connect();
        try {
            await connection.query('BEGIN');
            const curriculum = await connection.query(`SELECT id FROM user_curriculums
         WHERE id = $1 AND user_id = $2 AND status = 'active' FOR UPDATE`, [curriculumId, userId]);
            if (curriculum.rows.length === 0) {
                await connection.query('ROLLBACK');
                return null;
            }
            const sequence = await connection.query('SELECT COALESCE(MAX(sequence_number), 0) AS max FROM curriculum_lessons WHERE curriculum_id = $1', [curriculumId]);
            let nextSequence = Number(sequence.rows[0].max) + 1;
            for (const lesson of lessonInputs) {
                await connection.query(`INSERT INTO curriculum_lessons (
            curriculum_id, sequence_number, cefr_level, title, description, learning_objectives, vocabulary,
            grammar_targets, conversation_milestones, is_bonus
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)`, [
                    curriculumId,
                    nextSequence++,
                    lesson.cefrLevel,
                    lesson.title,
                    lesson.description || '',
                    JSON.stringify(lesson.learningObjectives || []),
                    JSON.stringify(lesson.vocabulary || []),
                    JSON.stringify(lesson.grammarTargets || []),
                    JSON.stringify(lesson.conversationMilestones || []),
                ]);
            }
            await connection.query('UPDATE user_curriculums SET updated_at = NOW() WHERE id = $1', [curriculumId]);
            await connection.query('COMMIT');
            return this.getCurriculum(userId, curriculumId);
        }
        catch (error) {
            await connection.query('ROLLBACK');
            throw error;
        }
        finally {
            connection.release();
        }
    }
    async updateCurriculumLesson(userId, curriculumId, lessonId, patch) {
        const connection = await this.pool.connect();
        try {
            await connection.query('BEGIN');
            const updated = await connection.query(`UPDATE curriculum_lessons cl
         SET status = $4,
             completion_score = COALESCE($5, cl.completion_score),
             started_at = CASE WHEN $4 = 'ongoing' THEN COALESCE(cl.started_at, NOW()) ELSE cl.started_at END,
             completed_at = CASE WHEN $4 = 'completed' THEN NOW() ELSE NULL END,
             updated_at = NOW()
         FROM user_curriculums uc
         WHERE cl.id = $1 AND cl.curriculum_id = $2
           AND uc.id = cl.curriculum_id AND uc.user_id = $3
         RETURNING cl.sequence_number`, [
                lessonId,
                curriculumId,
                userId,
                patch.status,
                patch.completionScore ?? null,
            ]);
            if (updated.rows.length === 0) {
                await connection.query('ROLLBACK');
                return null;
            }
            if (patch.status === 'ongoing') {
                await connection.query(`UPDATE curriculum_lessons
           SET status = 'upcoming', updated_at = NOW()
           WHERE curriculum_id = $1 AND id <> $2 AND status = 'ongoing'`, [curriculumId, lessonId]);
            }
            else if (patch.status === 'completed' || patch.status === 'skipped') {
                await connection.query(`UPDATE curriculum_lessons
           SET status = 'ongoing', started_at = NOW(), updated_at = NOW()
           WHERE id = (
             SELECT id FROM curriculum_lessons
             WHERE curriculum_id = $1 AND status = 'upcoming'
             ORDER BY sequence_number ASC LIMIT 1
           )
           AND NOT EXISTS (
             SELECT 1 FROM curriculum_lessons
             WHERE curriculum_id = $1 AND status = 'ongoing'
           )`, [curriculumId]);
            }
            await connection.query(`UPDATE user_curriculums uc
         SET status = CASE WHEN EXISTS (
               SELECT 1 FROM curriculum_lessons cl
               WHERE cl.curriculum_id = uc.id AND cl.status IN ('upcoming', 'ongoing')
             ) THEN 'active' ELSE 'completed' END,
             updated_at = NOW()
         WHERE uc.id = $1 AND uc.user_id = $2`, [curriculumId, userId]);
            await connection.query('COMMIT');
            return this.getCurriculum(userId, curriculumId);
        }
        catch (error) {
            await connection.query('ROLLBACK');
            throw error;
        }
        finally {
            connection.release();
        }
    }
    async listGrammarProgress(userId, targetLanguage) {
        const result = targetLanguage
            ? await this.pool.query('SELECT * FROM grammar_progress WHERE user_id = $1 AND target_language = $2 ORDER BY mastery_score ASC', [userId, targetLanguage])
            : await this.pool.query('SELECT * FROM grammar_progress WHERE user_id = $1 ORDER BY mastery_score ASC', [userId]);
        return result.rows.map((row) => ({
            id: String(row.id),
            userId: String(row.user_id),
            targetLanguage: row.target_language,
            grammarPattern: row.grammar_pattern,
            masteryScore: Number(row.mastery_score),
            occurrences: Number(row.occurrences),
            correctAttempts: Number(row.correct_attempts),
            totalAttempts: Number(row.total_attempts),
            lastUserUtterance: row.last_user_utterance,
            recastCorrection: row.recast_correction,
            grammarNote: row.grammar_note,
            lastPracticedAt: row.last_practiced_at ? new Date(row.last_practiced_at).toISOString() : null,
            updatedAt: new Date(row.updated_at).toISOString(),
        }));
    }
    async recordGrammarProgress(input) {
        const result = await this.pool.query(`INSERT INTO grammar_progress (
         user_id, target_language, grammar_pattern, mastery_score, occurrences, correct_attempts,
         total_attempts, last_user_utterance, recast_correction, grammar_note, last_practiced_at
       ) VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8,$9,NOW())
       ON CONFLICT (user_id, target_language, grammar_pattern) DO UPDATE SET
         occurrences = grammar_progress.occurrences + EXCLUDED.occurrences,
         correct_attempts = grammar_progress.correct_attempts + EXCLUDED.correct_attempts,
         total_attempts = grammar_progress.total_attempts + 1,
         mastery_score = LEAST(1, GREATEST(0,
           (grammar_progress.correct_attempts + EXCLUDED.correct_attempts + 1)::DOUBLE PRECISION /
           (grammar_progress.total_attempts + 3))),
         last_user_utterance = COALESCE(NULLIF(EXCLUDED.last_user_utterance, ''), grammar_progress.last_user_utterance),
         recast_correction = COALESCE(NULLIF(EXCLUDED.recast_correction, ''), grammar_progress.recast_correction),
         grammar_note = COALESCE(NULLIF(EXCLUDED.grammar_note, ''), grammar_progress.grammar_note),
         last_practiced_at = NOW(),
         updated_at = NOW()
       RETURNING *`, [
            input.userId,
            input.targetLanguage,
            input.grammarPattern,
            input.correct ? 0.67 : 0.33,
            input.correct ? 0 : 1,
            input.correct ? 1 : 0,
            input.userUtterance || '',
            input.recastCorrection || '',
            input.grammarNote || '',
        ]);
        const row = result.rows[0];
        return {
            id: String(row.id),
            userId: String(row.user_id),
            targetLanguage: row.target_language,
            grammarPattern: row.grammar_pattern,
            masteryScore: Number(row.mastery_score),
            occurrences: Number(row.occurrences),
            correctAttempts: Number(row.correct_attempts),
            totalAttempts: Number(row.total_attempts),
            lastUserUtterance: row.last_user_utterance,
            recastCorrection: row.recast_correction,
            grammarNote: row.grammar_note,
            lastPracticedAt: row.last_practiced_at ? new Date(row.last_practiced_at).toISOString() : null,
            updatedAt: new Date(row.updated_at).toISOString(),
        };
    }
    async listWorkbooks(userId) {
        const result = await this.pool.query('SELECT * FROM study_workbooks WHERE user_id = $1 ORDER BY created_at DESC', [userId]);
        return result.rows.map(mapWorkbookRow);
    }
    async createWorkbook(userId, input) {
        const result = await this.pool.query(`INSERT INTO study_workbooks (user_id, curriculum_id, title, workbook_content)
       VALUES ($1,$2,$3,$4) RETURNING *`, [
            userId,
            input.curriculumId || null,
            input.title,
            JSON.stringify(input.workbookContent),
        ]);
        return mapWorkbookRow(result.rows[0]);
    }
    async getWorkbook(userId, workbookId) {
        const result = await this.pool.query('SELECT * FROM study_workbooks WHERE user_id = $1 AND id = $2', [userId, workbookId]);
        return result.rows.length ? mapWorkbookRow(result.rows[0]) : null;
    }
    async markLessonComplete(userId, lessonId, score) {
        await this.pool.query(`INSERT INTO user_lesson_progress (user_id, lesson_id, completed, score, completed_at)
       VALUES ($1, $2, true, $3, NOW())
       ON CONFLICT (user_id, lesson_id)
       DO UPDATE SET completed = true, score = GREATEST(user_lesson_progress.score, EXCLUDED.score), completed_at = NOW()`, [userId, lessonId, score]);
        const lesson = await this.getLesson(lessonId);
        const profile = await this.getProfile(userId);
        if (lesson) {
            for (const v of lesson.vocabItems) {
                await this.upsertVocabulary({
                    userId,
                    wordOrPhrase: v.wordOrPhrase,
                    targetLanguage: profile.targetLanguage,
                    nativeTranslation: v.nativeTranslation,
                    ipa: v.ipa,
                    partOfSpeech: v.partOfSpeech,
                    contextSentence: v.contextSentence,
                    sourceType: 'curriculum',
                });
            }
        }
        await this.pool.query('UPDATE learner_profiles SET total_xp = total_xp + $2, updated_at = NOW() WHERE user_id = $1', [userId, Math.max(25, Math.round(score / 2))]);
        return {
            userId,
            lessonId,
            completed: true,
            score,
            completedAt: new Date().toISOString(),
        };
    }
    mapVocabRow(r) {
        const wordOrPhrase = String(r.word_or_phrase);
        const nativeTranslation = String(r.native_translation);
        const partOfSpeech = String(r.part_of_speech);
        const contextSentence = String(r.context_sentence);
        const audioUrl = String(r.audio_url || '');
        const exampleTarget = String(r.example_target || r.example_korean || '');
        return {
            id: String(r.id),
            userId: String(r.user_id),
            sessionId: r.session_id ? String(r.session_id) : null,
            wordOrPhrase,
            koreanWord: String(r.korean_word || ''),
            romanization: ['French', 'Spanish'].includes(String(r.target_language))
                ? null
                : r.romanization == null ? null : String(r.romanization),
            pronunciationGuide: String(r.pronunciation_guide || ''),
            phoneticNotes: String(r.phonetic_notes || ''),
            targetLanguage: String(r.target_language),
            nativeTranslation,
            englishMeaning: String(r.english_meaning || nativeTranslation),
            ipa: String(r.ipa || ''),
            partOfSpeech,
            wordType: String(r.word_type || partOfSpeech),
            contextSentence,
            exampleTarget,
            exampleKorean: exampleTarget,
            exampleEnglish: String(r.example_english || ''),
            audioUrl,
            pronunciationAudioUrl: String(r.pronunciation_audio_url || audioUrl),
            sourceType: r.source_type,
            source: r.source || 'conversation_auto',
            status: r.status || 'learning',
            masteryScore: Number(r.mastery_score),
            easeFactor: Number(r.ease_factor),
            intervalDays: Number(r.interval_days),
            reps: Number(r.reps),
            lapses: Number(r.lapses),
            nextReviewAt: new Date(String(r.next_review_at)).toISOString(),
            lastReviewedAt: r.last_reviewed_at ? new Date(String(r.last_reviewed_at)).toISOString() : null,
            createdAt: new Date(String(r.created_at)).toISOString(),
        };
    }
    async listVocabulary(userId, opts) {
        const clauses = ['user_id = $1'];
        const params = [userId];
        if (opts?.targetLanguage) {
            params.push(opts.targetLanguage);
            clauses.push(`target_language = $${params.length}`);
        }
        if (opts?.dueOnly) {
            clauses.push('next_review_at <= NOW()');
        }
        if (opts?.sourceType) {
            params.push(opts.sourceType);
            clauses.push(`source_type = $${params.length}`);
        }
        if (opts?.status) {
            params.push(opts.status);
            clauses.push(`status = $${params.length}`);
        }
        let limitSql = '';
        if (opts?.limit) {
            params.push(opts.limit);
            limitSql = `LIMIT $${params.length}`;
        }
        const res = await this.pool.query(`SELECT * FROM vocabulary_bank WHERE ${clauses.join(' AND ')} ORDER BY next_review_at ASC ${limitSql}`, params);
        return res.rows.map((r) => this.mapVocabRow(r));
    }
    async getDueVocabularyForReinforcement(userId, limit = 3, targetLanguage) {
        const all = await this.listVocabulary(userId, { targetLanguage });
        const now = Date.now();
        // Keep known words available in flashcards without resurfacing them in conversation.
        const difficult = all.filter((d) => d.status === 'difficult');
        const dueActive = all.filter((d) => d.status !== 'known' && d.status !== 'difficult' && new Date(d.nextReviewAt).getTime() <= now);
        const remainingActive = all.filter((d) => d.status !== 'known');
        const seen = new Set();
        const pool = [];
        for (const list of [difficult, dueActive, remainingActive]) {
            for (const item of list) {
                if (!seen.has(item.id)) {
                    pool.push(item);
                    seen.add(item.id);
                }
            }
            if (pool.length >= limit)
                break;
        }
        return prioritizeReinforcement(pool, limit);
    }
    async upsertVocabulary(input) {
        const f = resolveVocabFields(input);
        const embeddingLiteral = input.embedding && input.embedding.length > 0 ? `[${input.embedding.join(',')}]` : null;
        const res = await this.pool.query(`INSERT INTO vocabulary_bank (
        user_id, session_id, word_or_phrase, korean_word, romanization, pronunciation_guide, phonetic_notes,
        target_language, native_translation, english_meaning, ipa,
        part_of_speech, word_type, context_sentence, example_korean, example_target, example_english,
        audio_url, pronunciation_audio_url, source_type, source, status, embedding
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23::vector)
      ON CONFLICT (user_id, word_or_phrase) DO UPDATE SET
        session_id = COALESCE(EXCLUDED.session_id, vocabulary_bank.session_id),
        korean_word = COALESCE(NULLIF(EXCLUDED.korean_word, ''), vocabulary_bank.korean_word),
        romanization = CASE WHEN EXCLUDED.target_language IN ('French', 'Spanish') THEN NULL
          ELSE COALESCE(NULLIF(EXCLUDED.romanization, ''), vocabulary_bank.romanization) END,
        pronunciation_guide = COALESCE(NULLIF(EXCLUDED.pronunciation_guide, ''), vocabulary_bank.pronunciation_guide),
        phonetic_notes = COALESCE(NULLIF(EXCLUDED.phonetic_notes, ''), vocabulary_bank.phonetic_notes),
        native_translation = COALESCE(NULLIF(EXCLUDED.native_translation, ''), vocabulary_bank.native_translation),
        english_meaning = COALESCE(NULLIF(EXCLUDED.english_meaning, ''), vocabulary_bank.english_meaning),
        ipa = COALESCE(NULLIF(EXCLUDED.ipa, ''), vocabulary_bank.ipa),
        word_type = COALESCE(NULLIF(EXCLUDED.word_type, ''), vocabulary_bank.word_type),
        context_sentence = COALESCE(NULLIF(EXCLUDED.context_sentence, ''), vocabulary_bank.context_sentence),
        example_korean = COALESCE(NULLIF(EXCLUDED.example_korean, ''), vocabulary_bank.example_korean),
        example_target = COALESCE(NULLIF(EXCLUDED.example_target, ''), vocabulary_bank.example_target),
        example_english = COALESCE(NULLIF(EXCLUDED.example_english, ''), vocabulary_bank.example_english),
        audio_url = COALESCE(NULLIF(EXCLUDED.audio_url, ''), vocabulary_bank.audio_url),
        pronunciation_audio_url = COALESCE(NULLIF(EXCLUDED.pronunciation_audio_url, ''), vocabulary_bank.pronunciation_audio_url),
        embedding = COALESCE(EXCLUDED.embedding, vocabulary_bank.embedding)
      RETURNING *`, [
            input.userId,
            f.sessionId,
            f.normalized,
            f.koreanWord,
            f.romanization,
            f.pronunciationGuide,
            f.phoneticNotes,
            input.targetLanguage,
            input.nativeTranslation,
            f.englishMeaning,
            input.ipa,
            input.partOfSpeech,
            f.wordType,
            input.contextSentence,
            f.exampleTarget,
            f.exampleTarget,
            f.exampleEnglish,
            input.audioUrl || f.pronunciationAudioUrl || '',
            f.pronunciationAudioUrl,
            input.sourceType,
            f.source,
            f.status,
            embeddingLiteral,
        ]);
        return this.mapVocabRow(res.rows[0]);
    }
    async reviewVocabulary(userId, vocabId, rating) {
        const current = await this.pool.query('SELECT * FROM vocabulary_bank WHERE id = $1 AND user_id = $2', [vocabId, userId]);
        if (current.rows.length === 0)
            return null;
        const mapped = this.mapVocabRow(current.rows[0]);
        const schedule = scheduleReview(mapped, rating);
        const nextStatus = statusForRating(rating);
        const updated = await this.pool.query(`UPDATE vocabulary_bank
       SET ease_factor = $3, interval_days = $4, reps = $5, lapses = $6,
           mastery_score = $7, next_review_at = $8, last_reviewed_at = $9, status = $10
       WHERE id = $1 AND user_id = $2
       RETURNING *`, [
            vocabId,
            userId,
            schedule.easeFactor,
            schedule.intervalDays,
            schedule.reps,
            schedule.lapses,
            schedule.masteryScore,
            schedule.nextReviewAt,
            schedule.lastReviewedAt,
            nextStatus,
        ]);
        await this.pool.query('UPDATE learner_profiles SET total_xp = total_xp + $2, updated_at = NOW() WHERE user_id = $1', [userId, rating === 'again' ? 4 : 10]);
        return this.mapVocabRow(updated.rows[0]);
    }
    async updateVocabularyStatus(userId, vocabId, status) {
        const current = await this.pool.query('SELECT * FROM vocabulary_bank WHERE id = $1 AND user_id = $2', [vocabId, userId]);
        if (current.rows.length === 0)
            return null;
        const mapped = this.mapVocabRow(current.rows[0]);
        const rating = ratingForStatus(status);
        const schedule = scheduleReview(mapped, rating);
        const updated = await this.pool.query(`UPDATE vocabulary_bank
       SET ease_factor = $3, interval_days = $4, reps = $5, lapses = $6,
           mastery_score = $7, next_review_at = $8, last_reviewed_at = $9, status = $10
       WHERE id = $1 AND user_id = $2
       RETURNING *`, [
            vocabId,
            userId,
            schedule.easeFactor,
            schedule.intervalDays,
            schedule.reps,
            schedule.lapses,
            schedule.masteryScore,
            schedule.nextReviewAt,
            schedule.lastReviewedAt,
            status,
        ]);
        await this.pool.query('UPDATE learner_profiles SET total_xp = total_xp + $2, updated_at = NOW() WHERE user_id = $1', [userId, status === 'difficult' ? 4 : 10]);
        return this.mapVocabRow(updated.rows[0]);
    }
    async recordErrorEvent(input) {
        const profile = await this.getProfile(input.userId);
        const activeLang = input.targetLanguage || profile.targetLanguage;
        const res = await this.pool.query(`INSERT INTO error_events (user_id, target_language, error_pattern, user_utterance, recast_correction, grammar_note, occurrences)
       VALUES ($1,$2,$3,$4,$5,$6,1)
       ON CONFLICT (user_id, error_pattern) DO UPDATE SET
         target_language = EXCLUDED.target_language,
         user_utterance = EXCLUDED.user_utterance,
         recast_correction = EXCLUDED.recast_correction,
         grammar_note = COALESCE(NULLIF(EXCLUDED.grammar_note, ''), error_events.grammar_note),
         occurrences = error_events.occurrences + 1,
         updated_at = NOW()
       RETURNING *`, [
            input.userId,
            activeLang,
            input.errorPattern,
            input.userUtterance,
            input.recastCorrection,
            input.grammarNote,
        ]);
        await this.recordGrammarProgress({
            userId: input.userId,
            targetLanguage: activeLang,
            grammarPattern: input.errorPattern,
            userUtterance: input.userUtterance,
            recastCorrection: input.recastCorrection,
            grammarNote: input.grammarNote,
            correct: false,
        });
        const topErrors = await this.pool.query('SELECT * FROM error_events WHERE user_id = $1 AND target_language = $2 ORDER BY occurrences DESC LIMIT 3', [input.userId, profile.targetLanguage]);
        const weakSpots = topErrors.rows.map((e) => ({
            pattern: e.error_pattern,
            description: e.grammar_note,
            occurrences: e.occurrences,
            lastExample: e.user_utterance,
            correction: e.recast_correction,
            needsExplicitExplanation: e.occurrences >= 3 && !e.explained_to_user,
        }));
        await this.pool.query('UPDATE learner_profiles SET weak_spots = $2, updated_at = NOW() WHERE user_id = $1', [input.userId, JSON.stringify(weakSpots)]);
        const row = res.rows[0];
        return {
            id: row.id,
            userId: row.user_id,
            targetLanguage: row.target_language,
            errorPattern: row.error_pattern,
            userUtterance: row.user_utterance,
            recastCorrection: row.recast_correction,
            grammarNote: row.grammar_note,
            occurrences: row.occurrences,
            explainedToUser: row.explained_to_user,
            updatedAt: new Date(row.updated_at).toISOString(),
        };
    }
    async listErrorEvents(userId, targetLanguage) {
        const res = targetLanguage
            ? await this.pool.query('SELECT * FROM error_events WHERE user_id = $1 AND target_language = $2 ORDER BY occurrences DESC', [userId, targetLanguage])
            : await this.pool.query('SELECT * FROM error_events WHERE user_id = $1 ORDER BY occurrences DESC', [userId]);
        return res.rows.map((row) => ({
            id: row.id,
            userId: row.user_id,
            targetLanguage: row.target_language,
            errorPattern: row.error_pattern,
            userUtterance: row.user_utterance,
            recastCorrection: row.recast_correction,
            grammarNote: row.grammar_note,
            occurrences: row.occurrences,
            explainedToUser: row.explained_to_user,
            updatedAt: new Date(row.updated_at).toISOString(),
        }));
    }
    async markErrorExplained(userId, errorPattern) {
        await this.pool.query('UPDATE error_events SET explained_to_user = true, updated_at = NOW() WHERE user_id = $1 AND error_pattern = $2', [userId, errorPattern]);
    }
    async logSession(userId, lessonId, mode, turnCount, extractedVocabCount) {
        await this.pool.query(`INSERT INTO session_logs (user_id, lesson_id, mode, turn_count, extracted_vocab_count)
       VALUES ($1,$2,$3,$4,$5)`, [userId, lessonId, mode, turnCount, extractedVocabCount]);
        await this.pool.query('UPDATE learner_profiles SET total_xp = total_xp + $2, updated_at = NOW() WHERE user_id = $1', [userId, turnCount * 3 + extractedVocabCount * 5]);
    }
    async getAnalytics(userId) {
        const profile = await this.getProfile(userId);
        const [vocab, lessons, progress] = await Promise.all([
            this.listVocabulary(userId, { targetLanguage: profile.targetLanguage }),
            this.listLessons(profile.targetLanguage),
            this.listProgress(userId),
        ]);
        return buildAnalytics(profile, vocab, lessons, progress);
    }
}
export function createDataStore() {
    if (config.databaseUrl) {
        return new PostgresStore(config.databaseUrl);
    }
    return new LocalFileStore();
}
