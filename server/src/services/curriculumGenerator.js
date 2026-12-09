import { z } from 'zod';
import { config } from '../config.js';
import { generateWithFallback } from './geminiFallback.js';

const vocabularyItemSchema = z.object({
    word: z.string().trim().min(1),
    reading: z.string().default(''),
    romanization: z.string().nullable().optional(),
    pronunciationGuide: z.string().default(''),
    ipa: z.string().default(''),
    phoneticNotes: z.string().default(''),
    meaning: z.string().trim().min(1),
    exampleTarget: z.string().default(''),
    exampleEnglish: z.string().default(''),
});

const lessonSchema = z.object({
    title: z.string().trim().min(1).max(160),
    description: z.string().default(''),
    learningObjectives: z.array(z.string()).default([]),
    vocabulary: z.array(vocabularyItemSchema).default([]),
    grammarTargets: z.array(z.string()).default([]),
    conversationMilestones: z.array(z.string()).default([]),
});

const curriculumSchema = z.object({
    title: z.string().trim().min(1).max(160),
    lessons: z.array(lessonSchema).min(5).max(7),
});

const curriculumResponseSchema = {
    type: 'object',
    properties: {
        title: { type: 'string' },
        lessons: {
            type: 'array',
            minItems: 5,
            maxItems: 7,
            items: {
                type: 'object',
                properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                    learningObjectives: { type: 'array', items: { type: 'string' } },
                    vocabulary: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                word: { type: 'string' },
                                reading: { type: 'string' },
                                romanization: { type: ['string', 'null'] },
                                pronunciationGuide: { type: 'string' },
                                ipa: { type: 'string' },
                                phoneticNotes: { type: 'string' },
                                meaning: { type: 'string' },
                                exampleTarget: { type: 'string' },
                                exampleEnglish: { type: 'string' },
                            },
                            required: ['word', 'reading', 'romanization', 'pronunciationGuide', 'ipa', 'phoneticNotes', 'meaning', 'exampleTarget', 'exampleEnglish'],
                        },
                    },
                    grammarTargets: { type: 'array', items: { type: 'string' } },
                    conversationMilestones: { type: 'array', items: { type: 'string' } },
                },
                required: ['title', 'description', 'learningObjectives', 'vocabulary', 'grammarTargets', 'conversationMilestones'],
            },
        },
    },
    required: ['title', 'lessons'],
};

export async function generateInterestCurriculum(client, { targetLanguage, cefrLevel, interest }) {
    const interaction = await generateWithFallback((model) => client.interactions.create({
        model,
        store: false,
        input: `Create a practical language-learning curriculum for a ${cefrLevel} learner studying ${targetLanguage}. The entire path must stay locked to this exact interest: "${interest}". Return 5-7 sequential modules at the learner's level, with observable objectives, grammar targets, natural dialogues, and vocabulary. Never quote or reproduce copyrighted lyrics or show dialogue; create original practice lines. Provide accurate language-specific romanization (null for Spanish and French), IPA, naturally hyphenated pronunciation guidance, relevant tone/liaison/batchim notes, English meanings, and bilingual examples for every vocabulary item. For Japanese vocabulary with kanji, put the kana reading in the separate reading field and Modified Hepburn with macrons in romanization.`,
        response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: curriculumResponseSchema,
        },
    }), config.models.text);
    return curriculumSchema.parse(JSON.parse(interaction.output_text || '{}'));
}

export async function syncCurriculumVocabulary(store, userId, targetLanguage, curriculum) {
    for (const lesson of curriculum.lessons || []) {
        for (const item of lesson.vocabulary || []) {
            if (!item.word || !item.meaning)
                continue;
            await store.upsertVocabulary({
                userId,
                wordOrPhrase: item.word,
                targetLanguage,
                romanization: item.romanization || null,
                pronunciationGuide: item.pronunciationGuide || '',
                phoneticNotes: item.phoneticNotes || '',
                ipa: item.ipa || '',
                nativeTranslation: item.meaning,
                englishMeaning: item.meaning,
                exampleTarget: item.exampleTarget || '',
                exampleEnglish: item.exampleEnglish || '',
                contextSentence: item.exampleTarget || `${curriculum.title}: ${lesson.title}`,
                sourceType: 'curriculum',
                status: 'learning',
            });
        }
    }
}

export async function createInterestCurriculum(store, client, userId, profile, interest) {
    const generated = await generateInterestCurriculum(client, {
        targetLanguage: profile.targetLanguage,
        cefrLevel: profile.cefrLevel,
        interest,
    });
    const curriculum = await store.createCurriculum(userId, {
        targetLanguage: profile.targetLanguage,
        interest,
        title: generated.title,
        cefrLevel: profile.cefrLevel,
        topicLocked: true,
        lessons: generated.lessons,
    });
    await syncCurriculumVocabulary(store, userId, profile.targetLanguage, curriculum);
    return curriculum;
}

export const CURRICULUM_TOOL = {
    functionDeclarations: [{
        name: 'create_interest_curriculum',
        description: 'Create a personalized 5-7 module language curriculum when the learner asks to study a specific show, artist, genre, or interest track.',
        parameters: {
            type: 'OBJECT',
            properties: {
                interest: { type: 'STRING', description: 'The exact show, artist, genre, or learning interest requested by the learner.' },
            },
            required: ['interest'],
        },
    }],
};

export const CURRICULUM_INTERACTION_TOOL = {
    type: 'function',
    name: 'create_interest_curriculum',
    description: 'Create a personalized 5-7 module language curriculum when the learner asks to study a specific show, artist, genre, or interest track.',
    parameters: {
        type: 'object',
        properties: {
            interest: { type: 'string', description: 'The exact show, artist, genre, or learning interest requested by the learner.' },
        },
        required: ['interest'],
    },
};
