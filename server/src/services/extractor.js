import { z } from 'zod';
import { config } from '../config.js';
import { generateWithFallback } from './geminiFallback.js';
import { generateTextEmbedding, getGeminiClient } from './geminiClient.js';
import { getPronunciationRules, romanizeKorean } from './vocabLookup.js';
const ExtractionSchema = z.object({
    newVocabulary: z
        .array(z.object({
        wordOrPhrase: z.string(),
        nativeTranslation: z.string(),
        ipa: z.string().default(''),
        romanization: z.string().nullable().optional(),
        pronunciationGuide: z.string().default(''),
        phoneticNotes: z.string().default(''),
        partOfSpeech: z.string().default('phrase'),
        contextSentence: z.string(),
        sourceType: z.enum([
            'voice_lookup',
            'vision_lookup',
            'conversation_new',
            'pronunciation_mistake',
            'curriculum',
        ]),
    }))
        .default([]),
    mistakes: z
        .array(z.object({
        errorPattern: z.string(),
        userUtterance: z.string(),
        recastCorrection: z.string(),
        grammarNote: z.string(),
    }))
        .default([]),
    profileInsights: z
        .object({
        detectedInterests: z.array(z.string()).optional(),
        memoryNote: z.string().max(500).optional(),
        cefrAdjustmentHint: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).nullable().optional(),
    })
        .default({}),
    lessonProgress: z.object({
        lessonId: z.string().nullable(),
        verified: z.boolean(),
        score: z.number().int().min(0).max(100),
    }).default({ lessonId: null, verified: false, score: 0 }),
});
const EXTRACTION_JSON_SCHEMA = {
    type: 'object',
    properties: {
        newVocabulary: {
            type: 'array',
            description: 'Up to 3 useful target-language words/phrases learned, looked up, or corrected in this turn.',
            items: {
                type: 'object',
                properties: {
                    wordOrPhrase: { type: 'string' },
                    nativeTranslation: { type: 'string' },
                    ipa: { type: 'string' },
                    romanization: { type: ['string', 'null'] },
                    pronunciationGuide: { type: 'string' },
                    phoneticNotes: { type: 'string' },
                    partOfSpeech: { type: 'string' },
                    contextSentence: { type: 'string' },
                    sourceType: {
                        type: 'string',
                        enum: ['voice_lookup', 'vision_lookup', 'conversation_new', 'pronunciation_mistake'],
                    },
                },
                required: ['wordOrPhrase', 'nativeTranslation', 'ipa', 'romanization', 'pronunciationGuide', 'phoneticNotes', 'partOfSpeech', 'contextSentence', 'sourceType'],
            },
        },
        mistakes: {
            type: 'array',
            description: 'Recurring or notable grammar/pronunciation mistakes made by the learner in this turn.',
            items: {
                type: 'object',
                properties: {
                    errorPattern: { type: 'string', description: 'Short snake_case pattern key, e.g. ser_vs_estar_location' },
                    userUtterance: { type: 'string' },
                    recastCorrection: { type: 'string' },
                    grammarNote: { type: 'string' },
                },
                required: ['errorPattern', 'userUtterance', 'recastCorrection', 'grammarNote'],
            },
        },
        profileInsights: {
            type: 'object',
            properties: {
                detectedInterests: { type: 'array', items: { type: 'string' } },
                memoryNote: { type: 'string', description: 'A compact durable note about topics, favorites, goals, or follow-ups worth remembering across sessions.' },
                cefrAdjustmentHint: { type: ['string', 'null'], enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', null] },
            },
        },
        lessonProgress: {
            type: 'object',
            properties: {
                lessonId: { type: ['string', 'null'] },
                verified: { type: 'boolean' },
                score: { type: 'integer', minimum: 0, maximum: 100 },
            },
            required: ['lessonId', 'verified', 'score'],
        },
    },
    required: ['newVocabulary', 'mistakes', 'profileInsights', 'lessonProgress'],
};
export async function runExtractionWithGemini(input) {
    const client = getGeminiClient();
    if (!client)
        return null;
    const prompt = `Analyze this single language-learning conversation turn and extract structured Tier 2 memory items.
Learner target language: ${input.profile.targetLanguage} (native: ${input.profile.nativeLanguage}, CEFR: ${input.profile.cefrLevel}).
Turn modality: ${input.modality}.
Correction preference: ${input.profile.correctionPreference || 'balanced'} (gentle means only important errors; balanced includes meaningful grammar or unnatural phrasing; detailed includes useful sentence-level points).
Pronunciation output rules for ${input.profile.targetLanguage}: ${getPronunciationRules(input.profile.targetLanguage)}
${input.activeCurriculumLesson ? `Current curriculum lesson to evaluate: id=${input.activeCurriculumLesson.id}, title="${input.activeCurriculumLesson.title}", objectives=${JSON.stringify(input.activeCurriculumLesson.learningObjectives || [])}, grammar=${JSON.stringify(input.activeCurriculumLesson.grammarTargets || [])}, milestones=${JSON.stringify(input.activeCurriculumLesson.conversationMilestones || [])}.` : 'No active curriculum lesson.'}

USER SAID:
${input.userTranscript}

TUTOR REPLIED:
${input.tutorTranscript}

Rules:
- Extract 0–3 high-value target-language words/phrases that the user asked about ("How do you say...", "What's this called?"), learned from the tutor's reply, or struggled with.
- Set sourceType to "vision_lookup" if modality is "vision", "voice_lookup" if the user explicitly asked how to say something, "pronunciation_mistake" if correcting pronunciation, otherwise "conversation_new".
- Extract any clear grammar/vocab mistake into "mistakes" with a reusable snake_case errorPattern key.
- Set lessonProgress.verified true only when the learner's own target-language output in this turn demonstrates the listed current lesson objectives; otherwise use false, score 0, and a null lessonId. Never count the tutor's explanation as learner practice. When verified, return the exact current lesson id.
- In profileInsights.memoryNote, capture one short durable conversation detail or follow-up worth remembering; leave it empty for small talk with no lasting value.
- Return valid JSON matching the schema.`;
    const interaction = await generateWithFallback((model) => client.interactions.create({
        model,
        input: prompt,
        store: false,
        response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: EXTRACTION_JSON_SCHEMA,
        },
    }), config.models.text);
    if (!interaction.output_text)
        return null;
    const parsed = JSON.parse(interaction.output_text);
    return ExtractionSchema.parse(parsed);
}
/**
 * Background Extraction Worker:
 * Runs asynchronously after each conversational turn, persists extracted
 * vocabulary to Tier 2 (synced with SRS) and updates Tier 3 learner profile weak spots.
 */
export async function processTurnMemoryAsync(store, input) {
    if (!input.userTranscript.trim() && !input.tutorTranscript.trim()) {
        return { savedVocabulary: [], recordedErrorsCount: 0, corrections: [], usedGemini: false };
    }
    let extraction = null;
    let usedGemini = false;
    try {
        extraction = await runExtractionWithGemini(input);
        usedGemini = extraction !== null;
    }
    catch (err) {
        console.warn('[extractor] Gemini extraction error:', err.message);
    }
    if (!extraction) {
        return { savedVocabulary: [], recordedErrorsCount: 0, corrections: [], usedGemini: false };
    }
    const savedVocabulary = [];
    for (const vocab of extraction.newVocabulary) {
        const embedding = await generateTextEmbedding(`${vocab.wordOrPhrase} (${vocab.nativeTranslation}): ${vocab.contextSentence}`);
        const isKorean = input.profile.targetLanguage === 'Korean';
        const saved = await store.upsertVocabulary({
            userId: input.userId,
            sessionId: input.sessionId ?? null,
            wordOrPhrase: vocab.wordOrPhrase,
            koreanWord: isKorean ? vocab.wordOrPhrase : '',
            targetLanguage: input.profile.targetLanguage,
            nativeTranslation: vocab.nativeTranslation,
            englishMeaning: vocab.nativeTranslation,
            ipa: vocab.ipa,
            romanization: input.profile.targetLanguage === 'French' || input.profile.targetLanguage === 'Spanish'
                ? null
                : vocab.romanization || (input.profile.targetLanguage === 'Korean' ? romanizeKorean(vocab.wordOrPhrase) : ''),
            pronunciationGuide: vocab.pronunciationGuide,
            phoneticNotes: vocab.phoneticNotes,
            partOfSpeech: vocab.partOfSpeech,
            wordType: vocab.partOfSpeech,
            contextSentence: vocab.contextSentence,
            exampleKorean: isKorean ? vocab.contextSentence : '',
            sourceType: vocab.sourceType,
            source: vocab.sourceType === 'voice_lookup' ? 'transcript_click' : 'conversation_auto',
            status: 'learning',
            embedding,
        });
        savedVocabulary.push(saved);
    }
    let recordedErrorsCount = 0;
    for (const m of extraction.mistakes) {
        await store.recordErrorEvent({
            userId: input.userId,
            targetLanguage: input.profile.targetLanguage,
            errorPattern: m.errorPattern,
            userUtterance: m.userUtterance,
            recastCorrection: m.recastCorrection,
            grammarNote: m.grammarNote,
        });
        recordedErrorsCount += 1;
    }
    let completedCurriculumLesson = false;
    if (input.activeCurriculum &&
        input.activeCurriculumLesson &&
        extraction.lessonProgress.verified &&
        extraction.lessonProgress.lessonId === input.activeCurriculumLesson.id &&
        extraction.lessonProgress.score >= 70) {
        await store.updateCurriculumLesson(input.userId, input.activeCurriculum.id, input.activeCurriculumLesson.id, {
            status: 'completed',
            completionScore: extraction.lessonProgress.score,
        });
        completedCurriculumLesson = true;
    }
    if (extraction.profileInsights.detectedInterests &&
        extraction.profileInsights.detectedInterests.length > 0) {
        const mergedInterests = Array.from(new Set([...input.profile.interests, ...extraction.profileInsights.detectedInterests])).slice(0, 8);
        await store.updateProfile(input.userId, { interests: mergedInterests });
    }
    if (extraction.profileInsights.memoryNote?.trim()) {
        const currentMemory = input.profile.summaryText || '';
        const memoryLines = currentMemory.split('\n').filter(Boolean);
        const note = extraction.profileInsights.memoryNote.trim();
        await store.updateProfile(input.userId, {
            summaryText: [note, ...memoryLines.filter((line) => line !== note)].slice(0, 5).join('\n').slice(0, 1200),
        });
    }
    return {
        savedVocabulary,
        recordedErrorsCount,
        completedCurriculumLesson,
        corrections: extraction.mistakes.map((mistake) => ({
            userUtterance: mistake.userUtterance,
            recastCorrection: mistake.recastCorrection,
            grammarNote: mistake.grammarNote,
        })),
        usedGemini,
    };
}
