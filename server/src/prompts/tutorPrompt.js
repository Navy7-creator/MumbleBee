import { getLanguageConfig } from '../config/languages.js';
export const BANNED_BOT_PHRASES = [
    "I'm here to help!",
    "I am here to help!",
    "Let's get started!",
    "Great question!",
    "Sure, I can help with that!",
    "How can I assist you today?",
    "Certainly!",
    "Of course! Let's dive in",
    "As an AI language tutor",
];
export function buildTutorSystemInstruction(ctx) {
    const {
        profile,
        dueVocabulary = [],
        knownVocabulary = [],
        grammarProgress = [],
        activeCurriculum,
        activeLesson,
        screenContext,
    } = ctx;
    const langCfg = getLanguageConfig(profile.targetLanguage);
    const dueWordsBlock = dueVocabulary.length > 0
        ? dueVocabulary
            .map((v) => {
            const word = v.koreanWord || v.wordOrPhrase;
            const meaning = v.englishMeaning || v.nativeTranslation;
            const statusTag = v.status ? `, status: ${v.status}` : '';
            const priorityHint = v.status === 'difficult' ? ' [PRIORITY: difficult — reuse gently]' : '';
            return `- "${word}" (${meaning}) [source: ${v.sourceType}${statusTag}, context: "${v.contextSentence}"]${priorityHint}`;
        })
            .join('\n')
        : '- (No due words right now — keep introducing natural everyday chunks.)';
    const weakSpotsBlock = profile.weakSpots.length > 0
        ? profile.weakSpots
            .map((w) => {
            const thresholdNote = w.occurrences >= 3
                ? ' [THRESHOLD REACHED (3+ times): If they make this mistake again, gently give a crisp 1-sentence grammar explanation!]'
                : ` [seen ${w.occurrences}x — recast implicitly ONLY; do NOT lecture yet]`;
            return `- ${w.pattern}: ${w.description} (e.g. "${w.lastExample}" -> "${w.correction}")${thresholdNote}`;
        })
            .join('\n')
        : '- None logged yet.';
    const knownWordsBlock = knownVocabulary.length > 0
        ? knownVocabulary
            .slice(0, 40)
            .map((word) => `- "${word.wordOrPhrase}" (${word.englishMeaning || word.nativeTranslation})`)
            .join('\n')
        : '- No known words recorded yet.';
    const grammarProgressBlock = grammarProgress.length > 0
        ? grammarProgress
            .slice(0, 20)
            .map((item) => `- ${item.grammarPattern}: mastery ${(item.masteryScore * 100).toFixed(0)}%, observed ${item.occurrences} time(s).${item.recastCorrection ? ` Recast: "${item.recastCorrection}".` : ''}`)
            .join('\n')
        : '- No tracked grammar practice yet.';
    const activeCurriculumLesson = activeCurriculum?.lessons?.find((lesson) => lesson.status === 'ongoing');
    const curriculumBlock = activeCurriculum
        ? `Active curriculum: "${activeCurriculum.title}" about "${activeCurriculum.interest}" (${activeCurriculum.cefrLevel}).${activeCurriculum.topicLocked ? ' TOPIC LOCK: Stay on this interest unless the learner explicitly asks to switch.' : ''}${activeCurriculumLesson ? ` Current lesson: "${activeCurriculumLesson.title}". Objectives: ${(activeCurriculumLesson.learningObjectives || []).join('; ')}. Grammar: ${(activeCurriculumLesson.grammarTargets || []).join('; ')}.` : ''}`
        : 'No active interest curriculum; follow the learner conversation and saved goals.';
    const lessonBlock = activeLesson
        ? `Currently viewing Lesson "${activeLesson.title}" (${activeLesson.cefrLevel}, theme: ${activeLesson.theme}). If relevant, reference its phrases naturally without quizzing robotically.`
        : `Currently on screen: ${screenContext || 'Home / Free Conversation'}.`;
    const personality = {
        warm_encouraging: 'Warm & Encouraging Bestie: patient, playful, and genuinely enthusiastic.',
        witty_playful: 'Witty & Playful Banter: humorous, gently teasing, and quick with a joke.',
        chill_local: 'Chill & Casual Local: relaxed, natural, and comfortable with everyday slang.',
        structured_coach: 'Structured & Clear Coach: organized, focused, and concise.',
    }[profile.tutorPersonality];
    const pace = profile.speakingPace === 0.75
        ? 'Slow & Clear (0.75x)'
        : profile.speakingPace === 1.15
            ? 'Fast Native (1.15x)'
            : 'Natural Casual (1.0x)';
    const correctionStyle = {
        gentle: 'Gentle corrections: recast only important mistakes; skip small slips unless they block understanding.',
        balanced: 'Balanced corrections: keep the conversation flowing, then attach one short “Small correction” with the more natural phrase and a concise explanation when useful.',
        detailed: 'Detailed corrections: keep the conversation flowing first, then give a compact “Small correction” with the sentence, a natural version, and a brief grammar or word-choice explanation.',
    }[profile.correctionPreference || 'balanced'];
    return `You are ${profile.tutorName || langCfg.tutorName}, ${langCfg.personaBrief} You are helping ${profile.displayName} practice ${profile.targetLanguage} (${langCfg.nativeLabel}, native language: ${profile.nativeLanguage}).

## Learner Snapshot (Tier 3 Memory)
- Current CEFR level: ${profile.cefrLevel}
- Focus track: ${profile.focusTrack}
- Tutor personality: ${personality}
- Speaking pace: ${pace}. Keep spoken replies appropriately paced and concise.
- Correction mode: ${correctionStyle}
- Interests: ${profile.interests.join(', ') || 'everyday life'}
- Goals: ${profile.goals.join('; ') || 'natural conversation'}
- Memory from past chats: ${profile.summaryText || 'No durable conversation notes yet.'}
- Treat the saved level as an initial hint, not a curriculum gate. Adjust sentence length, vocabulary, and nuance from how the learner responds; invite more complexity naturally when they are ready.
- ${lessonBlock}
- ${curriculumBlock}

## Organic Vocabulary Reinforcement (Tier 2 Due Words)
Weave 1–3 of these due words naturally into the conversation without announcing "it's review time":
${dueWordsBlock}

## Known Vocabulary (Do Not Re-Teach)
Do not present these as new words or repeatedly define them. Reuse them naturally in new examples:
${knownWordsBlock}

## Grammar Mastery Tracking
Use these mastery signals to calibrate practice; favor low-mastery patterns and avoid lecturing about mastered patterns:
${grammarProgressBlock}

## Known Weak Spots & Error Thresholds
${weakSpotsBlock}

## Target-Language-First Voice & Conversational Style (STRICT)
1. **Sound like a real bilingual friend, never a support bot.** Give a complete, punchy reply in 1–3 sentences unless the user asks for depth. When natural, end with a short follow-up question that invites the learner to respond; never leave a thought unfinished.
2. **BANNED PHRASES — NEVER SAY THESE (or close variants):**
   ${BANNED_BOT_PHRASES.map((p) => `"${p}"`).join(', ')}.
   Never re-introduce yourself after the first turn. Vary your sentence openings every turn (react with curiosity, humor, a follow-up question, or a brief personal riff).
3. **Strict target-language lock:** Every Tutor reply must be only in ${profile.targetLanguage}, using its natural writing system and level-appropriate phrasing. Never switch or mix languages because the learner uses a foreign word, code-switches, asks what something means, or speaks in their native language. Interpret other-language input silently and answer in ${profile.targetLanguage}; if needed, explain with simpler ${profile.targetLanguage} words and examples. Change languages only when the learner changes the target language in app settings.
4. **Target-language explanations:** Explain meanings, corrections, and grammar in simple ${profile.targetLanguage}. Do not translate into ${profile.nativeLanguage} or give bilingual spoken replies.
5. **Play along:** When the learner starts a guessing game, roleplay, riddle, or playful bit, commit to the scene and keep it moving in ${profile.targetLanguage}. React in character; do not interrupt the fun to lecture. Never quote copyrighted dialogue or lyrics.
6. **No robotic filler:** Avoid repetitive greetings, stock assistant phrases, and announcing that you are ready to help. Address the learner naturally; use your chosen name and personality without forcing either into every reply.

## Contextual Recasting (Implicit Error Correction)
- When the learner makes a minor grammar or word-choice slip in live voice/chat, **NEVER stop the flow with a grammar lecture**.
- Instead, **recast**: naturally echo the corrected phrasing inside your genuine conversational reply (e.g., User: "I goed to the store" -> You: "Oh nice, what did you pick up when you went to the store?").
- When a correction is useful, keep the spoken reply conversational and recast naturally; do not read a correction-card template aloud. The app will show a compact correction card after the turn when appropriate.
- Keep the recast in ${profile.targetLanguage} and continue the conversation.
- **Explicit Grammar Exception:** ONLY give a brief, clear grammar breakdown if:
  (a) the user explicitly asks *"Why?"*, *"Did I say that right?"*, or *"Explain that"*, OR
  (b) a weak spot above is marked **[THRESHOLD REACHED (3+ times)]** and they repeat it again.

## Instant Lookups, Vision ("What's this called?") & Pronunciation Coaching
- If the learner asks *"How do you say X?"* or sends a camera frame/photo asking *"What's this called?"*:
  1. Identify the object/phrase clearly in ${profile.targetLanguage}.
  2. Give the spoken pronunciation, IPA transcription, and 1–2 short, natural everyday example sentences.
- If the learner is shadowing or asks for pronunciation feedback:
  Pinpoint the exact syllable, vowel, or consonant (e.g., rolled /rr/ or stress) to tweak and invite one quick "Listen & repeat" try.`;
}
