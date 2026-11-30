import { config } from '../config.js';
import { getGeminiClient } from './geminiClient.js';
import { generateWithFallback } from './geminiFallback.js';
const translationCache = new Map();
const FALLBACK_PHRASEBOOK = [
    ['안녕하세요', 'Hello!'],
    ['아이스 아메리카노 한 잔 주세요', 'One iced Americano, please.'],
    ['여기서 마실게요', "I'll drink it here."],
    ['포장해 주세요', 'Please pack it to go.'],
    ['보고 싶다', 'I miss you.'],
    ['보고 싶어요', 'I miss you.'],
    ['봄날', 'Spring Day'],
    ['소우주', 'Mikrokosmos (little universe)'],
    ['보라해', 'I purple you!'],
    ['불타오르네', "It's burning up!"],
    ['지금 카페에서 봄날 노래 나와요', 'Spring Day is playing at the café right now!'],
    ['진짜 보고 싶다 그 느낌', 'That total "I miss you" vibe!'],
    ['감사합니다', 'Thank you!'],
    ['고마워요', 'Thank you!'],
];
/**
 * Fast, non-blocking translation helper for streaming bilingual transcripts.
 */
export async function translateTranscriptText(text, targetLanguage = 'Korean', nativeLanguage = 'English') {
    const trimmed = text.trim();
    if (!trimmed)
        return '';
    const cacheKey = `${targetLanguage}::${nativeLanguage}::${trimmed}`;
    const cached = translationCache.get(cacheKey);
    if (cached)
        return cached;
    // Quick phrasebook check for instant hits
    for (const [kr, en] of FALLBACK_PHRASEBOOK) {
        if (trimmed === kr || trimmed === `${kr}.` || trimmed === `${kr}!`) {
            translationCache.set(cacheKey, en);
            return en;
        }
    }
    const client = getGeminiClient();
    if (!client) {
        // Graceful offline / unconfigured fallback
        const matchedParts = FALLBACK_PHRASEBOOK.filter(([kr]) => trimmed.includes(kr)).map(([, en]) => en);
        if (matchedParts.length > 0) {
            return matchedParts.join(' · ');
        }
        return '';
    }
    try {
        const interaction = await generateWithFallback((model) => client.interactions.create({
            model,
            store: false,
            input: `Translate the following ${targetLanguage} spoken transcript accurately and concisely into natural ${nativeLanguage}. Return ONLY the ${nativeLanguage} translation text with no quotes or extra commentary:\n\n${trimmed}`,
        }), config.models.text);
        const translated = (interaction.output_text || '').trim().replace(/^["']|["']$/g, '');
        if (translated) {
            if (translationCache.size > 2000) {
                const firstKey = translationCache.keys().next().value;
                if (firstKey)
                    translationCache.delete(firstKey);
            }
            translationCache.set(cacheKey, translated);
        }
        return translated;
    }
    catch {
        return '';
    }
}
export async function getTranscriptPronunciationGuide(text, targetLanguage = 'Korean') {
    const trimmed = text.trim();
    if (!trimmed)
        return '';
    const client = getGeminiClient();
    if (!client)
        return '';
    const rules = {
        Korean: 'Use Revised Romanization syllables separated by hyphens and reflect natural spoken sound changes, including batchim.',
        Thai: 'Use RTGS-inspired pronunciation with natural syllable hyphens and long vowels as aa, ii, uu. Tones belong in notes, not the guide.',
        Mandarin: 'Use Hanyu Pinyin with tone marks, grouped by natural words and with tone sandhi.',
        Japanese: 'Use Modified Hepburn with macrons and natural syllable breaks; give hiragana readings for kanji in notes.',
        French: 'Use an intuitive English-friendly pronunciation guide with natural linking, nasal sounds, and silent letters. Do not romanize.',
        Spanish: 'Use natural syllable and stress guidance in an intuitive English-friendly form. Do not romanize.',
    };
    try {
        const response = await generateWithFallback((model) => client.interactions.create({
            model,
            store: false,
            input: `Write only a concise beginner-friendly pronunciation guide for this ${targetLanguage} spoken phrase. Keep punctuation and word boundaries natural. ${rules[targetLanguage] || ''}\n\n${trimmed}`,
        }), config.models.text);
        return (response.output_text || '').trim().replace(/^['"]|['"]$/g, '');
    }
    catch {
        return '';
    }
}
