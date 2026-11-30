import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config.js';
import { SEED_ERRORS, SEED_LESSONS, SEED_PROFILE, SEED_PROGRESS, SEED_USER_ID, SEED_VOCABULARY, } from './seedData.js';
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
        exampleKorean: input.exampleKorean || (isKorean ? input.contextSentence : ''),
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
        };
    }
    async init() {
        const dir = path.dirname(this.filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        if (fs.existsSync(this.filePath)) {
            const raw = fs.readFileSync(this.filePath, 'utf-8');
            this.data = JSON.parse(raw);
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
        // Always include difficult words + currently due learning words first
        const difficult = all.filter((d) => d.status === 'difficult');
        const dueActive = all.filter((d) => d.status !== 'known' && d.status !== 'difficult' && new Date(d.nextReviewAt).getTime() <= now);
        const remainingActive = all.filter((d) => d.status !== 'known');
        const seen = new Set();
        const pool = [];
        for (const list of [difficult, dueActive, remainingActive, all]) {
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
                exampleKorean: f.exampleKorean || existing.exampleKorean || '',
                exampleEnglish: f.exampleEnglish || existing.exampleEnglish || '',
                audioUrl: input.audioUrl || existing.audioUrl,
                pronunciationAudioUrl: f.pronunciationAudioUrl || existing.pronunciationAudioUrl || existing.audioUrl,
                status: input.status || existing.status || 'learning',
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
            exampleKorean: f.exampleKorean,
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
          part_of_speech, word_type, context_sentence, example_korean, example_english,
          audio_url, pronunciation_audio_url, source_type, source, status, mastery_score,
          ease_factor, interval_days, reps, lapses, next_review_at, last_reviewed_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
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
            exampleKorean: String(r.example_korean || ''),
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
        const difficult = all.filter((d) => d.status === 'difficult');
        const dueActive = all.filter((d) => d.status !== 'known' && d.status !== 'difficult' && new Date(d.nextReviewAt).getTime() <= now);
        const remainingActive = all.filter((d) => d.status !== 'known');
        const seen = new Set();
        const pool = [];
        for (const list of [difficult, dueActive, remainingActive, all]) {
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
        part_of_speech, word_type, context_sentence, example_korean, example_english,
        audio_url, pronunciation_audio_url, source_type, source, status, embedding
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::vector)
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
            f.exampleKorean,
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
