import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getLanguageConfig } from '../config/languages.js';
import { getPlacementQuestionsForLanguage } from '../data/placementQuestions.js';
import { buildTutorSystemInstruction } from '../prompts/tutorPrompt.js';
import { processTurnMemoryAsync } from '../services/extractor.js';
import { generateWithFallback } from '../services/geminiFallback.js';
import { generateSpeechWav, generateTextEmbedding, getGeminiClient, isGeminiConfigured, } from '../services/geminiClient.js';
import { previewIntervals } from '../services/srs.js';
import { translateTranscriptText } from '../services/translator.js';
import { lookupVocabularyWord } from '../services/vocabLookup.js';
import { getProfileWithTutorPreferences, supabaseTutorPreferences, } from '../services/supabaseTutorPreferences.js';
export function createApiRouter(store, sessionMemory) {
    const router = Router();
    const getUserId = (req) => (typeof req.headers['x-user-id'] === 'string' && req.headers['x-user-id']) || config.defaultUserId;
    router.get('/health', (_req, res) => {
        res.json({
            ok: true,
            geminiConfigured: isGeminiConfigured(),
            databaseMode: config.databaseUrl ? 'postgres+pgvector' : 'local-file-store',
            sessionMemoryMode: config.upstashRedisRestUrl && config.upstashRedisRestToken ? 'upstash-redis' : 'in-memory-ttl',
            supabasePreferencesConfigured: supabaseTutorPreferences.isConfigured(),
            models: config.models,
        });
    });
    router.get('/profile', async (req, res, next) => {
        try {
            const profile = await getProfileWithTutorPreferences(store, getUserId(req));
            res.json(profile);
        }
        catch (e) {
            next(e);
        }
    });
    router.patch('/profile', async (req, res, next) => {
        try {
            const schema = z.object({
                displayName: z.string().min(1).max(80).optional(),
                nativeLanguage: z.string().min(2).max(40).optional(),
                targetLanguage: z.string().min(2).max(40).optional(),
                focusTrack: z.string().min(1).max(120).optional(),
                tutorName: z.string().min(1).max(80).optional(),
                tutorPersonality: z
                    .enum(['warm_encouraging', 'witty_playful', 'chill_local', 'structured_coach'])
                    .optional(),
                speakingPace: z.union([z.literal(0.75), z.literal(1), z.literal(1.15)]).optional(),
                correctionPreference: z.enum(['gentle', 'balanced', 'detailed']).optional(),
                onboardingComplete: z.boolean().optional(),
                cefrLevel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).optional(),
                interests: z.array(z.string()).max(10).optional(),
                goals: z.array(z.string()).max(8).optional(),
            });
            const patch = schema.parse(req.body);
            const userId = getUserId(req);
            supabaseTutorPreferences.assertConfiguredOrAbsent();
            let preferenceStorage = 'local';
            if (supabaseTutorPreferences.isConfigured()) {
                preferenceStorage = (await supabaseTutorPreferences.upsert(userId, patch)) ? 'supabase' : 'local';
            }
            const updated = await store.updateProfile(userId, patch);
            res.json({
                ...updated,
                preferenceStorage,
            });
        }
        catch (e) {
            next(e);
        }
    });
    router.get('/analytics', async (req, res, next) => {
        try {
            const analytics = await store.getAnalytics(getUserId(req));
            res.json(analytics);
        }
        catch (e) {
            next(e);
        }
    });
    router.get('/lessons', async (req, res, next) => {
        try {
            const userId = getUserId(req);
            const profile = await getProfileWithTutorPreferences(store, userId);
            const targetLanguage = typeof req.query.lang === 'string' && req.query.lang
                ? req.query.lang
                : profile.targetLanguage;
            const [lessons, progress] = await Promise.all([
                store.listLessons(targetLanguage),
                store.listProgress(userId),
            ]);
            const progressMap = new Map(progress.map((p) => [p.lessonId, p]));
            res.json(lessons.map((lesson) => ({
                ...lesson,
                progress: progressMap.get(lesson.id) || {
                    userId,
                    lessonId: lesson.id,
                    completed: false,
                    score: 0,
                    completedAt: null,
                },
            })));
        }
        catch (e) {
            next(e);
        }
    });
    router.get('/lessons/:id', async (req, res, next) => {
        try {
            const lesson = await store.getLesson(req.params.id);
            if (!lesson) {
                res.status(404).json({ error: 'Lesson not found' });
                return;
            }
            res.json(lesson);
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/lessons/:id/complete', async (req, res, next) => {
        try {
            const { score = 100 } = z.object({ score: z.number().min(0).max(100).optional() }).parse(req.body || {});
            const progress = await store.markLessonComplete(getUserId(req), req.params.id, score);
            res.json(progress);
        }
        catch (e) {
            next(e);
        }
    });
    router.get('/vocabulary', async (req, res, next) => {
        try {
            const userId = getUserId(req);
            const profile = await store.getProfile(userId);
            const dueOnly = req.query.dueOnly === 'true';
            const sourceType = req.query.sourceType;
            const status = typeof req.query.status === 'string' && ['known', 'learning', 'difficult'].includes(req.query.status)
                ? req.query.status
                : undefined;
            const targetLanguage = typeof req.query.lang === 'string' && req.query.lang
                ? req.query.lang
                : profile.targetLanguage;
            const items = await store.listVocabulary(userId, { dueOnly, sourceType, status, targetLanguage });
            res.json(items.map((item) => ({
                ...item,
                intervalPreviews: previewIntervals(item),
            })));
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/vocabulary', async (req, res, next) => {
        try {
            const schema = z.object({
                sessionId: z.string().nullable().optional(),
                wordOrPhrase: z.string().min(1),
                koreanWord: z.string().optional(),
                romanization: z.string().nullable().optional(),
                pronunciationGuide: z.string().optional(),
                phoneticNotes: z.string().optional(),
                targetLanguage: z.string().default('Spanish'),
                nativeTranslation: z.string().min(1),
                englishMeaning: z.string().optional(),
                ipa: z.string().default(''),
                partOfSpeech: z.string().default('phrase'),
                wordType: z.string().optional(),
                contextSentence: z.string().default(''),
                exampleKorean: z.string().optional(),
                exampleEnglish: z.string().optional(),
                audioUrl: z.string().optional(),
                pronunciationAudioUrl: z.string().optional(),
                sourceType: z
                    .enum(['voice_lookup', 'vision_lookup', 'conversation_new', 'pronunciation_mistake', 'curriculum'])
                    .default('voice_lookup'),
                source: z.enum(['transcript_click', 'conversation_auto']).optional(),
                status: z.enum(['known', 'learning', 'difficult']).optional(),
            });
            const body = schema.parse(req.body);
            const embedding = await generateTextEmbedding(`${body.wordOrPhrase} (${body.nativeTranslation}): ${body.contextSentence}`);
            const item = await store.upsertVocabulary({
                userId: getUserId(req),
                ...body,
                embedding,
            });
            res.status(201).json({ ...item, intervalPreviews: previewIntervals(item) });
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/vocabulary/batch', async (req, res, next) => {
        try {
            const schema = z.object({
                sessionId: z.string().optional(),
                targetLanguage: z.string().default('Korean'),
                items: z
                    .array(z.object({
                    wordOrPhrase: z.string().optional(),
                    koreanWord: z.string().min(1),
                    romanization: z.string().nullable().default(''),
                    pronunciationGuide: z.string().default(''),
                    phoneticNotes: z.string().default(''),
                    pronunciationAudioUrl: z.string().default(''),
                    englishMeaning: z.string().min(1),
                    ipa: z.string().default(''),
                    wordType: z.string().default('Word'),
                    exampleKorean: z.string().default(''),
                    exampleEnglish: z.string().default(''),
                    status: z.enum(['known', 'learning', 'difficult']).default('learning'),
                    source: z.enum(['transcript_click', 'conversation_auto']).default('transcript_click'),
                    sourceType: z
                        .enum(['voice_lookup', 'vision_lookup', 'conversation_new', 'pronunciation_mistake', 'curriculum'])
                        .optional(),
                }))
                    .min(1)
                    .max(100),
            });
            const body = schema.parse(req.body);
            const userId = getUserId(req);
            const saved = [];
            for (const entry of body.items) {
                const word = (entry.wordOrPhrase || entry.koreanWord).trim();
                const item = await store.upsertVocabulary({
                    userId,
                    sessionId: body.sessionId || null,
                    wordOrPhrase: word,
                    koreanWord: entry.koreanWord.trim(),
                    romanization: entry.romanization,
                    pronunciationGuide: entry.pronunciationGuide,
                    phoneticNotes: entry.phoneticNotes,
                    targetLanguage: body.targetLanguage,
                    nativeTranslation: entry.englishMeaning,
                    englishMeaning: entry.englishMeaning,
                    ipa: entry.ipa,
                    partOfSpeech: entry.wordType.toLowerCase(),
                    wordType: entry.wordType,
                    contextSentence: entry.exampleKorean || word,
                    exampleKorean: entry.exampleKorean || word,
                    exampleEnglish: entry.exampleEnglish,
                    audioUrl: entry.pronunciationAudioUrl,
                    pronunciationAudioUrl: entry.pronunciationAudioUrl,
                    sourceType: entry.sourceType ||
                        (entry.source === 'transcript_click' ? 'voice_lookup' : 'conversation_new'),
                    source: entry.source,
                    status: entry.status,
                });
                saved.push({ ...item, intervalPreviews: previewIntervals(item) });
            }
            res.status(201).json({ savedCount: saved.length, items: saved });
        }
        catch (e) {
            next(e);
        }
    });
    const handleStatusUpdate = async (req, res) => {
        const { status } = z.object({ status: z.enum(['known', 'learning', 'difficult']) }).parse(req.body);
        const updated = await store.updateVocabularyStatus(getUserId(req), req.params.id, status);
        if (!updated) {
            res.status(404).json({ error: 'Vocabulary card not found' });
            return;
        }
        res.json({ ...updated, intervalPreviews: previewIntervals(updated) });
    };
    router.patch('/vocabulary/:id/status', async (req, res, next) => {
        try {
            await handleStatusUpdate(req, res);
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/vocabulary/:id/status', async (req, res, next) => {
        try {
            await handleStatusUpdate(req, res);
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/vocab/lookup', async (req, res, next) => {
        try {
            const body = z
                .object({
                word: z.string().min(1),
                sentence: z.string().optional(),
                targetLanguage: z.string().optional(),
                nativeLanguage: z.string().optional(),
                includeAudio: z.boolean().optional(),
            })
                .parse(req.body);
            const userId = getUserId(req);
            const profile = await store.getProfile(userId);
            const result = await lookupVocabularyWord(store, {
                userId,
                word: body.word,
                sentence: body.sentence,
                targetLanguage: body.targetLanguage || profile.targetLanguage,
                nativeLanguage: body.nativeLanguage || profile.nativeLanguage,
                includeAudio: body.includeAudio,
            });
            res.json(result);
        }
        catch (e) {
            next(e);
        }
    });
    router.get('/vocab/lookup', async (req, res, next) => {
        try {
            const word = typeof req.query.word === 'string' ? req.query.word : '';
            if (!word.trim()) {
                res.status(400).json({ error: 'MISSING_WORD', message: 'Query parameter "word" is required.' });
                return;
            }
            const sentence = typeof req.query.sentence === 'string' ? req.query.sentence : undefined;
            const targetLanguage = typeof req.query.lang === 'string' ? req.query.lang : undefined;
            const userId = getUserId(req);
            const profile = await store.getProfile(userId);
            const result = await lookupVocabularyWord(store, {
                userId,
                word,
                sentence,
                targetLanguage: targetLanguage || profile.targetLanguage,
                nativeLanguage: profile.nativeLanguage,
                includeAudio: req.query.audio !== 'false',
            });
            res.json(result);
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/vocabulary/:id/review', async (req, res, next) => {
        try {
            const { rating } = z.object({ rating: z.enum(['again', 'hard', 'good', 'easy']) }).parse(req.body);
            const updated = await store.reviewVocabulary(getUserId(req), req.params.id, rating);
            if (!updated) {
                res.status(404).json({ error: 'Vocabulary card not found' });
                return;
            }
            res.json({ ...updated, intervalPreviews: previewIntervals(updated) });
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/vocabulary/sync-offline', async (req, res, next) => {
        try {
            const schema = z.object({
                reviews: z.array(z.object({
                    vocabId: z.string(),
                    rating: z.enum(['again', 'hard', 'good', 'easy']),
                })),
            });
            const { reviews } = schema.parse(req.body);
            const userId = getUserId(req);
            const updated = [];
            for (const r of reviews) {
                const resItem = await store.reviewVocabulary(userId, r.vocabId, r.rating);
                if (resItem)
                    updated.push(resItem);
            }
            res.json({ synced: updated.length, items: updated });
        }
        catch (e) {
            next(e);
        }
    });
    router.get('/errors', async (req, res, next) => {
        try {
            const userId = getUserId(req);
            const profile = await store.getProfile(userId);
            const errors = await store.listErrorEvents(userId, profile.targetLanguage);
            res.json(errors);
        }
        catch (e) {
            next(e);
        }
    });
    router.post(['/tutor/word-gloss', '/sidekick/word-gloss'], async (req, res, next) => {
        try {
            const { word, sentence = '', targetLanguage = 'Spanish', nativeLanguage = 'English' } = z
                .object({
                word: z.string().min(1),
                sentence: z.string().optional(),
                targetLanguage: z.string().optional(),
                nativeLanguage: z.string().optional(),
            })
                .parse(req.body);
            const client = getGeminiClient();
            if (!client) {
                res.status(503).json({
                    error: 'GEMINI_API_KEY_MISSING',
                    message: 'Configure GEMINI_API_KEY on the server for live word-level glosses.',
                });
                return;
            }
            const interaction = await generateWithFallback((model) => client.interactions.create({
                model,
                store: false,
                input: `Give a crisp dictionary gloss for the ${targetLanguage} word/token "${word}" in this context: "${sentence}". Target translation language: ${nativeLanguage}.`,
                response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: {
                        type: 'object',
                        properties: {
                            wordOrPhrase: { type: 'string' },
                            nativeTranslation: { type: 'string' },
                            ipa: { type: 'string' },
                            partOfSpeech: { type: 'string' },
                            exampleSentence: { type: 'string' },
                            usageNote: { type: 'string' },
                        },
                        required: ['wordOrPhrase', 'nativeTranslation', 'ipa', 'partOfSpeech', 'exampleSentence', 'usageNote'],
                    },
                },
            }), config.models.text);
            res.json(JSON.parse(interaction.output_text || '{}'));
        }
        catch (e) {
            next(e);
        }
    });
    router.post(['/tutor/lookup', '/sidekick/lookup'], async (req, res, next) => {
        try {
            const schema = z.object({
                query: z.string().default("What's this called?"),
                imageBase64: z.string().optional(),
                mimeType: z.string().default('image/jpeg'),
                saveToSrs: z.boolean().default(true),
            });
            const body = schema.parse(req.body);
            const userId = getUserId(req);
            const profile = await store.getProfile(userId);
            const client = getGeminiClient();
            if (!client) {
                res.status(503).json({
                    error: 'GEMINI_API_KEY_MISSING',
                    message: 'Set GEMINI_API_KEY in .env to run Gemini multimodal vision & phrase lookups.',
                });
                return;
            }
            const inputContent = [
                {
                    type: 'text',
                    text: `Learner asks: "${body.query}".
Target language: ${profile.targetLanguage} (CEFR ${profile.cefrLevel}, native: ${profile.nativeLanguage}).
${body.imageBase64 ? 'Identify the primary object, menu item, or sign shown in the image.' : 'Translate and teach the most natural everyday way locals say this.'}
Provide: wordOrPhrase, nativeTranslation, ipa, partOfSpeech, examples (1-2 natural sentences with translations), and a concise spokenFriendTip (no robotic phrasing).`,
                },
            ];
            if (body.imageBase64) {
                inputContent.push({
                    type: 'image',
                    data: body.imageBase64,
                    mime_type: body.mimeType,
                });
            }
            const interaction = await generateWithFallback((model) => client.interactions.create({
                model,
                store: false,
                input: [{ type: 'user_input', content: inputContent }],
                response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: {
                        type: 'object',
                        properties: {
                            wordOrPhrase: { type: 'string' },
                            nativeTranslation: { type: 'string' },
                            ipa: { type: 'string' },
                            partOfSpeech: { type: 'string' },
                            examples: {
                                type: 'array',
                                items: {
                                    type: 'object',
                                    properties: {
                                        target: { type: 'string' },
                                        native: { type: 'string' },
                                    },
                                    required: ['target', 'native'],
                                },
                            },
                            spokenFriendTip: { type: 'string' },
                        },
                        required: ['wordOrPhrase', 'nativeTranslation', 'ipa', 'partOfSpeech', 'examples', 'spokenFriendTip'],
                    },
                },
            }), config.models.text);
            const parsed = JSON.parse(interaction.output_text || '{}');
            let savedCard = null;
            if (body.saveToSrs && parsed.wordOrPhrase) {
                savedCard = await store.upsertVocabulary({
                    userId,
                    wordOrPhrase: parsed.wordOrPhrase,
                    targetLanguage: profile.targetLanguage,
                    nativeTranslation: parsed.nativeTranslation,
                    ipa: parsed.ipa || '',
                    partOfSpeech: parsed.partOfSpeech || 'phrase',
                    contextSentence: parsed.examples?.[0]?.target || body.query,
                    sourceType: body.imageBase64 ? 'vision_lookup' : 'voice_lookup',
                });
            }
            res.json({ ...parsed, savedCard });
        }
        catch (e) {
            next(e);
        }
    });
    router.post(['/tutor/pronunciation', '/sidekick/pronunciation'], async (req, res, next) => {
        try {
            const schema = z.object({
                targetPhrase: z.string().min(1),
                spokenTranscript: z.string().optional(),
                audioBase64: z.string().optional(),
                mimeType: z.string().default('audio/wav'),
            });
            const body = schema.parse(req.body);
            const userId = getUserId(req);
            const profile = await store.getProfile(userId);
            const client = getGeminiClient();
            if (!client) {
                res.status(503).json({
                    error: 'GEMINI_API_KEY_MISSING',
                    message: 'Set GEMINI_API_KEY in .env for Gemini pronunciation coaching.',
                });
                return;
            }
            const contentBlocks = [
                {
                    type: 'text',
                    text: `Evaluate the learner's pronunciation of the ${profile.targetLanguage} phrase: "${body.targetPhrase}".
${body.spokenTranscript ? `ASR transcript heard: "${body.spokenTranscript}".` : ''}
Break the target phrase into syllable/word segments, rate overall accuracy 0-100, flag any specific mispronounced syllables or tones, and give one encouraging, concrete articulatory tip for a "Listen & Repeat" shadowing loop.`,
                },
            ];
            if (body.audioBase64) {
                contentBlocks.push({
                    type: 'audio',
                    data: body.audioBase64,
                    mime_type: body.mimeType,
                });
            }
            const interaction = await generateWithFallback((model) => client.interactions.create({
                model,
                store: false,
                input: [{ type: 'user_input', content: contentBlocks }],
                response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: {
                        type: 'object',
                        properties: {
                            overallScore: { type: 'number' },
                            heardTranscript: { type: 'string' },
                            syllables: {
                                type: 'array',
                                items: {
                                    type: 'object',
                                    properties: {
                                        segment: { type: 'string' },
                                        ipa: { type: 'string' },
                                        status: { type: 'string', enum: ['accurate', 'needs_polish', 'missed'] },
                                        note: { type: 'string' },
                                    },
                                    required: ['segment', 'ipa', 'status', 'note'],
                                },
                            },
                            coachingTip: { type: 'string' },
                        },
                        required: ['overallScore', 'heardTranscript', 'syllables', 'coachingTip'],
                    },
                },
            }), config.models.text);
            const result = JSON.parse(interaction.output_text || '{}');
            if (typeof result.overallScore === 'number' && result.overallScore < 75) {
                await store.upsertVocabulary({
                    userId,
                    wordOrPhrase: body.targetPhrase,
                    targetLanguage: profile.targetLanguage,
                    nativeTranslation: 'Shadowing practice phrase',
                    ipa: '',
                    partOfSpeech: 'pronunciation drill',
                    contextSentence: body.targetPhrase,
                    sourceType: 'pronunciation_mistake',
                });
            }
            res.json(result);
        }
        catch (e) {
            next(e);
        }
    });
    router.post(['/tutor/chat', '/sidekick/chat'], async (req, res, next) => {
        try {
            const schema = z.object({
                sessionId: z.string().default('default-text-session'),
                message: z.string().min(1),
                lessonId: z.string().optional(),
                screenContext: z.string().optional(),
            });
            const body = schema.parse(req.body);
            const userId = getUserId(req);
            const client = getGeminiClient();
            if (!client) {
                res.status(503).json({
                    error: 'GEMINI_API_KEY_MISSING',
                    message: 'Set GEMINI_API_KEY in .env to start a live Tutor conversation.',
                });
                return;
            }
            const profile = await getProfileWithTutorPreferences(store, userId);
            const langCfg = getLanguageConfig(profile.targetLanguage);
            const [dueVocabulary, activeLesson] = await Promise.all([
                store.getDueVocabularyForReinforcement(userId, 3, profile.targetLanguage),
                body.lessonId ? store.getLesson(body.lessonId) : Promise.resolve(null),
            ]);
            const systemInstruction = buildTutorSystemInstruction({
                profile,
                dueVocabulary,
                activeLesson,
                screenContext: body.screenContext,
            });
            const history = await sessionMemory.getTurnsAsync(body.sessionId);
            const transcriptContext = history
                .slice(-10)
                .map((t) => `${t.role === 'user' ? 'Learner' : langCfg.tutorName}: ${t.text}`)
                .join('\n');
            const interaction = await generateWithFallback((model) => client.interactions.create({
                model,
                system_instruction: systemInstruction,
                store: false,
                input: transcriptContext
                    ? `Recent conversation:\n${transcriptContext}\n\nLearner: ${body.message}`
                    : body.message,
            }), config.models.text);
            const reply = interaction.output_text || '';
            const now = new Date().toISOString();
            sessionMemory.appendTurn(body.sessionId, userId, {
                role: 'user',
                text: body.message,
                timestamp: now,
                modality: 'text',
            });
            sessionMemory.appendTurn(body.sessionId, userId, {
                role: 'tutor',
                text: reply,
                timestamp: now,
                modality: 'text',
            });
            // Async Tier 2 extraction
            void processTurnMemoryAsync(store, {
                userId,
                sessionId: body.sessionId,
                userTranscript: body.message,
                tutorTranscript: reply,
                modality: 'text',
                profile,
            });
            const englishTranslation = await translateTranscriptText(reply, profile.targetLanguage, profile.nativeLanguage);
            res.json({
                reply,
                koreanText: reply,
                targetText: reply,
                englishTranslation,
                dueWordsInjected: dueVocabulary.map((v) => v.wordOrPhrase),
            });
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/tts', async (req, res, next) => {
        try {
            const { text, style, targetLanguage } = z
                .object({
                text: z.string().min(1).max(600),
                style: z.string().optional(),
                targetLanguage: z.string().optional(),
            })
                .parse(req.body);
            const voice = targetLanguage ? getLanguageConfig(targetLanguage).voiceName : 'Kore';
            const audio = await generateSpeechWav(text, style, voice);
            if (!audio) {
                res.status(503).json({
                    error: 'GEMINI_API_KEY_MISSING',
                    message: 'GEMINI_API_KEY is not configured; browser Web Speech fallback can be used.',
                });
                return;
            }
            res.json(audio);
        }
        catch (e) {
            next(e);
        }
    });
    router.get('/placement', async (req, res, next) => {
        try {
            const profile = await store.getProfile(getUserId(req));
            const lang = typeof req.query.lang === 'string' && req.query.lang ? req.query.lang : profile.targetLanguage;
            const questions = getPlacementQuestionsForLanguage(lang);
            res.json({
                targetLanguage: lang,
                questions: questions.map(({ correctIndex: _c, ...q }) => q),
            });
        }
        catch (e) {
            next(e);
        }
    });
    router.post('/placement/submit', async (req, res, next) => {
        try {
            const { answers, targetLanguage } = z
                .object({
                answers: z.record(z.string(), z.number()),
                targetLanguage: z.string().optional(),
            })
                .parse(req.body);
            const userId = getUserId(req);
            const profile = await store.getProfile(userId);
            const questions = getPlacementQuestionsForLanguage(targetLanguage || profile.targetLanguage);
            let score = 0;
            const results = questions.map((q) => {
                const chosen = answers[q.id];
                const correct = chosen === q.correctIndex;
                if (correct)
                    score += 1;
                return { id: q.id, level: q.level, correct };
            });
            let assignedLevel = 'A1';
            if (score >= 6)
                assignedLevel = 'C1';
            else if (score >= 5)
                assignedLevel = 'B2';
            else if (score >= 4)
                assignedLevel = 'B1';
            else if (score >= 3)
                assignedLevel = 'A2';
            const updated = await store.updateProfile(userId, {
                cefrLevel: assignedLevel,
                skillScores: {
                    ...profile.skillScores,
                    reading: Math.min(95, Math.max(profile.skillScores.reading, 25 + score * 11)),
                    writing: Math.min(95, Math.max(profile.skillScores.writing, 22 + score * 10)),
                },
            });
            res.json({ score, total: questions.length, assignedLevel, results, profile: updated });
        }
        catch (e) {
            next(e);
        }
    });
    return router;
}
