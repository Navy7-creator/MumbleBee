import { config } from '../config.js';
import { getLanguageConfig } from '../config/languages.js';
import { generateSpeechWav, getGeminiClient } from './geminiClient.js';
import { GeminiRateLimitError, generateWithFallback } from './geminiFallback.js';
const HANGUL_BASE = 0xac00;
const HANGUL_END = 0xd7a3;
const INITIALS = [
    'g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's',
    'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h',
];
const MEDIALS = [
    'a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa',
    'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i',
];
const FINALS = [
    '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k',
    'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't',
    't', 'ng', 't', 't', 'k', 't', 'p', 't',
];
/**
 * Deterministic Revised Romanization of Korean for Hangul text.
 */
export function romanizeKorean(text) {
    let out = '';
    for (const ch of text) {
        const code = ch.charCodeAt(0);
        if (code >= HANGUL_BASE && code <= HANGUL_END) {
            const offset = code - HANGUL_BASE;
            const ini = Math.floor(offset / 588);
            const med = Math.floor((offset % 588) / 28);
            const fin = offset % 28;
            out += `${INITIALS[ini]}${MEDIALS[med]}${FINALS[fin]}`;
        }
        else {
            out += ch;
        }
    }
    return out.trim();
}
export function approximateKoreanIpa(text) {
    const rom = romanizeKorean(text);
    return rom
        .replace(/eo/g, 'ʌ')
        .replace(/eu/g, 'ɯ')
        .replace(/ae/g, 'ɛ')
        .replace(/ng/g, 'ŋ')
        .replace(/j/g, 'tɕ')
        .replace(/ch/g, 'tɕʰ');
}
const KOREAN_MINI_DICT = {
    봄날: {
        lemma: '봄날',
        romanization: 'bomnal',
        ipa: 'pomnal',
        meaning: 'spring day',
        wordType: 'Noun',
        exampleKorean: '추운 겨울이 지나고 따뜻한 봄날이 왔어요.',
        exampleEnglish: 'The cold winter passed and a warm spring day arrived.',
    },
    소우주: {
        lemma: '소우주',
        romanization: 'souju',
        ipa: 'soudu',
        meaning: 'microcosm, little universe',
        wordType: 'Noun',
        exampleKorean: '우리 각자는 빛나는 하나의 소우주예요.',
        exampleEnglish: 'Each of us is a shining little universe.',
    },
    보라해: {
        lemma: '보라하다',
        romanization: 'borahada',
        ipa: 'poɾaɦada',
        meaning: 'to purple someone (trust and love for a long time)',
        wordType: 'Verb',
        exampleKorean: '아미 여러분, 언제나 보라해요!',
        exampleEnglish: 'ARMY, I purple you always!',
    },
    보고: {
        lemma: '보다',
        romanization: 'boda',
        ipa: 'poda',
        meaning: 'to see, watch, look; miss (in 보고 싶다)',
        wordType: 'Verb',
        exampleKorean: '친구들이 너무 보고 싶어요.',
        exampleEnglish: 'I miss my friends so much.',
    },
    싶다: {
        lemma: '싶다',
        romanization: 'sipda',
        ipa: 'ɕip̚t͈a',
        meaning: 'to want to (auxiliary verb/adjective)',
        wordType: 'Adjective',
        exampleKorean: '서울 카페에 가고 싶어요.',
        exampleEnglish: 'I want to go to a café in Seoul.',
    },
    싶어요: {
        lemma: '싶다',
        romanization: 'sipda',
        ipa: 'ɕip̚t͈a',
        meaning: 'want to / would like to (polite)',
        wordType: 'Adjective',
        exampleKorean: '따뜻한 커피가 마시고 싶어요.',
        exampleEnglish: 'I want to drink a warm coffee.',
    },
    아이스: {
        lemma: '아이스',
        romanization: 'aiseu',
        ipa: 'aisɯ',
        meaning: 'iced (cold drink)',
        wordType: 'Noun',
        exampleKorean: '아이스 아메리카노 한 잔 주세요.',
        exampleEnglish: 'One iced Americano, please.',
    },
    아메리카노: {
        lemma: '아메리카노',
        romanization: 'amerikano',
        ipa: 'ameɾikʰano',
        meaning: 'Americano (espresso + water)',
        wordType: 'Noun',
        exampleKorean: '아침마다 아메리카노를 마셔요.',
        exampleEnglish: 'I drink an Americano every morning.',
    },
    주세요: {
        lemma: '주다',
        romanization: 'juda',
        ipa: 'tɕuda',
        meaning: 'please give me (polite request)',
        wordType: 'Verb',
        exampleKorean: '물 한 잔 주세요.',
        exampleEnglish: 'Please give me a glass of water.',
    },
    카페: {
        lemma: '카페',
        romanization: 'kape',
        ipa: 'kʰapʰe',
        meaning: 'café, coffee shop',
        wordType: 'Noun',
        exampleKorean: '지금 홍대 카페에서 공부하고 있어요.',
        exampleEnglish: 'I am studying at a café in Hongdae right now.',
    },
    커피: {
        lemma: '커피',
        romanization: 'keopi',
        ipa: 'kʰʌpʰi',
        meaning: 'coffee',
        wordType: 'Noun',
        exampleKorean: '이 카페 커피가 정말 맛있어요.',
        exampleEnglish: 'The coffee at this café is really delicious.',
    },
    노래: {
        lemma: '노래',
        romanization: 'norae',
        ipa: 'noɾɛ',
        meaning: 'song, singing',
        wordType: 'Noun',
        exampleKorean: '이 노래를 매일 들어요.',
        exampleEnglish: 'I listen to this song every day.',
    },
    기다리고: {
        lemma: '기다리다',
        romanization: 'gidarida',
        ipa: 'kidaɾida',
        meaning: 'to wait (for)',
        wordType: 'Verb',
        exampleKorean: '봄날처럼 따뜻하게 기다리고 있어요.',
        exampleEnglish: 'I am waiting warmly like a spring day.',
    },
    기다리다: {
        lemma: '기다리다',
        romanization: 'gidarida',
        ipa: 'kidaɾida',
        meaning: 'to wait (for)',
        wordType: 'Verb',
        exampleKorean: '역 앞에서 친구를 기다리고 있어요.',
        exampleEnglish: 'I am waiting for my friend in front of the station.',
    },
    진짜: {
        lemma: '진짜',
        romanization: 'jinjja',
        ipa: 'tɕintɕ͈a',
        meaning: 'really, truly, genuine',
        wordType: 'Adverb',
        exampleKorean: '오늘 날씨가 진짜 좋아요!',
        exampleEnglish: 'The weather today is really nice!',
    },
    너무: {
        lemma: '너무',
        romanization: 'neomu',
        ipa: 'nʌmu',
        meaning: 'so much, very, too',
        wordType: 'Adverb',
        exampleKorean: '공연이 너무 감동적이었어요.',
        exampleEnglish: 'The concert was so moving.',
    },
    지금: {
        lemma: '지금',
        romanization: 'jigeum',
        ipa: 'tɕiɡɯm',
        meaning: 'now, right now',
        wordType: 'Noun',
        exampleKorean: '지금 어디에 있어요?',
        exampleEnglish: 'Where are you right now?',
    },
    안녕하세요: {
        lemma: '안녕하세요',
        romanization: 'annyeonghaseyo',
        ipa: 'annjʌŋɦasejo',
        meaning: 'hello, good day (polite)',
        wordType: 'Expression',
        exampleKorean: '안녕하세요! 오늘 기분이 어때요?',
        exampleEnglish: 'Hello! How are you feeling today?',
    },
    감사합니다: {
        lemma: '감사하다',
        romanization: 'gamsahada',
        ipa: 'kamsaɦada',
        meaning: 'thank you (formal polite)',
        wordType: 'Verb',
        exampleKorean: '도와주셔서 정말 감사합니다!',
        exampleEnglish: 'Thank you so much for helping!',
    },
    고마워요: {
        lemma: '고맙다',
        romanization: 'gomapda',
        ipa: 'komap̚t͈a',
        meaning: 'thank you (polite friendly)',
        wordType: 'Adjective',
        exampleKorean: '따뜻한 말 정말 고마워요.',
        exampleEnglish: 'Thank you so much for your kind words.',
    },
    불타오르네: {
        lemma: '불타오르다',
        romanization: 'bultaoreuda',
        ipa: 'pultʰaoɾɯda',
        meaning: 'to flare up, burn passionately (Fire!)',
        wordType: 'Verb',
        exampleKorean: '무대 에너지가 진짜 불타오르네!',
        exampleEnglish: 'The stage energy is truly burning up!',
    },
    응원봉: {
        lemma: '응원봉',
        romanization: 'eungwonbong',
        ipa: 'ɯŋwʌnboŋ',
        meaning: 'cheering lightstick (ARMY Bomb)',
        wordType: 'Noun',
        exampleKorean: '콘서트에서 응원봉을 흔들어요.',
        exampleEnglish: 'I wave my lightstick at the concert.',
    },
    맛있어요: {
        lemma: '맛있다',
        romanization: 'masitda',
        ipa: 'maɕit̚t͈a',
        meaning: 'to be delicious, tasty',
        wordType: 'Adjective',
        exampleKorean: '이 떡볶이 정말 맛있어요!',
        exampleEnglish: 'This tteokbokki is really delicious!',
    },
    포장해: {
        lemma: '포장하다',
        romanization: 'pojanghada',
        ipa: 'pʰodʑaŋɦada',
        meaning: 'to pack / wrap to go',
        wordType: 'Verb',
        exampleKorean: '커피는 포장해 주세요.',
        exampleEnglish: 'Please pack the coffee to go.',
    },
};
const COMMON_PARTICLES = ['에서', '에게', '처럼', '부터', '까지', '으로', '이랑', '하고', '은', '는', '이', '가', '을', '를', '에', '도', '만', '의', '로'];
function stripCommonSuffix(word) {
    for (const p of COMMON_PARTICLES) {
        if (word.length > p.length && word.endsWith(p)) {
            return { stem: word.slice(0, -p.length), particle: p };
        }
    }
    return { stem: word, particle: null };
}
class VocabLookupCache {
    map = new Map();
    maxEntries = 1000;
    ttlMs = 24 * 60 * 60 * 1000;
    get(key) {
        const entry = this.map.get(key);
        if (!entry)
            return null;
        if (Date.now() > entry.expiresAt) {
            this.map.delete(key);
            return null;
        }
        // refresh LRU order
        this.map.delete(key);
        this.map.set(key, entry);
        return entry.payload;
    }
    set(key, payload) {
        if (this.map.size >= this.maxEntries) {
            const oldestKey = this.map.keys().next().value;
            if (oldestKey)
                this.map.delete(oldestKey);
        }
        this.map.set(key, { payload, expiresAt: Date.now() + this.ttlMs });
    }
}
export const vocabLookupCache = new VocabLookupCache();
const VOCAB_REDIS_TTL_SECONDS = 30 * 24 * 60 * 60;
function redisConfigured() {
    return Boolean(config.upstashRedisRestUrl && config.upstashRedisRestToken);
}
async function readRedisVocabulary(key) {
    if (!redisConfigured())
        return null;
    try {
        const response = await fetch(config.upstashRedisRestUrl, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${config.upstashRedisRestToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(['GET', key]),
        });
        if (!response.ok)
            return null;
        const result = (await response.json());
        if (!result.result)
            return null;
        const payload = JSON.parse(result.result);
        if (!payload || typeof payload.englishMeaning !== 'string' || typeof payload.exampleKorean !== 'string') {
            return null;
        }
        return payload;
    }
    catch {
        return null;
    }
}
function persistVocabulary(key, payload) {
    vocabLookupCache.set(key, payload);
    if (!redisConfigured())
        return;
    void fetch(config.upstashRedisRestUrl, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${config.upstashRedisRestToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(['SET', key, JSON.stringify(payload), 'EX', String(VOCAB_REDIS_TTL_SECONDS)]),
    }).catch(() => {
        // The local lookup cache remains available when Redis is temporarily unreachable.
    });
}
function addTargetLanguageAliases(payload, targetLanguage) {
    return {
        ...payload,
        targetWord: payload.surfaceForm,
        dictionaryForm: payload.koreanWord,
        targetLanguage,
        nativeTranslation: payload.englishMeaning,
        supportTranslation: payload.englishMeaning,
        exampleTarget: payload.exampleKorean,
        exampleTranslation: payload.exampleEnglish,
    };
}
function cleanSurfaceWord(raw) {
    return raw.trim().replace(/^[¿¡.,!?;:"'()「」『』~·…]+|[.,!?;:"'()「」『』~·…]+$/g, '');
}
async function resolveAudioUrl(word, targetLanguage, includeAudio) {
    if (!includeAudio) {
        return { pronunciationAudioUrl: '' };
    }
    try {
        const langCfg = getLanguageConfig(targetLanguage);
        const wav = await generateSpeechWav(word, `clear, natural ${targetLanguage} pronunciation`, langCfg.voiceName);
        if (wav?.audioBase64) {
            const dataUrl = `data:${wav.mimeType};base64,${wav.audioBase64}`;
            return {
                pronunciationAudioUrl: dataUrl,
                audioBase64: wav.audioBase64,
                audioMimeType: wav.mimeType,
            };
        }
    }
    catch {
        // Fallback cleanly to client Web Speech / TTS endpoint
    }
    return { pronunciationAudioUrl: '' };
}
export function getPronunciationRules(language) {
    const rules = {
        Korean: 'Use Revised Romanization for romanization, without syllable hyphens. Put natural spoken syllable breaks and sound changes (including batchim liaison/assimilation) in pronunciationGuide, e.g. 안녕하세요 → an-nyeong-ha-se-yo. IPA is welcome.',
        Thai: 'Use an RTGS-inspired romanization. pronunciationGuide should use natural syllable hyphens, preserve long vowels (aa, ii, uu), and reflect spoken pronunciation. Put tone details separately in phoneticNotes; IPA is welcome.',
        Mandarin: 'Use Hanyu Pinyin with tone marks in romanization. Group pronunciationGuide by natural spoken words, preserve tone marks, and note tone sandhi in phoneticNotes. IPA is welcome.',
        Japanese: 'Use unhyphenated Modified Hepburn with macrons in romanization and include hiragana reading for kanji in phoneticNotes. Put natural learner-friendly syllable breaks in pronunciationGuide. IPA is welcome.',
        French: 'Set romanization to null. Provide IPA and a natural learner-friendly pronunciationGuide, noting nasal vowels, silent letters, and liaison in phoneticNotes.',
        Spanish: 'Set romanization to null. Provide IPA and natural syllable/stress guidance in pronunciationGuide; note regional pronunciation differences in phoneticNotes when relevant.',
    };
    return rules[language] || 'Provide a standard romanization when applicable, IPA, and a natural beginner-friendly pronunciationGuide.';
}
export async function lookupVocabularyWord(store, input) {
    const surfaceForm = cleanSurfaceWord(input.word);
    const targetLanguage = input.targetLanguage || 'Korean';
    const nativeLanguage = input.nativeLanguage || 'English';
    const sentence = (input.sentence || '').trim();
    const includeAudio = input.includeAudio !== false;
    const normalizedWord = surfaceForm.normalize('NFKC').trim().toLocaleLowerCase();
    const cacheKey = `vocab:${targetLanguage.normalize('NFKC').trim().toLocaleLowerCase()}:${normalizedWord}`;
    const cached = vocabLookupCache.get(cacheKey);
    if (cached) {
        return { ...cached, cached: true };
    }
    const remoteCached = await readRedisVocabulary(cacheKey);
    if (remoteCached) {
        vocabLookupCache.set(cacheKey, remoteCached);
        return { ...remoteCached, cached: true };
    }
    // 1. Try Gemini structured lookup when configured
    const client = getGeminiClient();
    if (client) {
        try {
            const interaction = await generateWithFallback((model) => client.interactions.create({
                model,
                store: false,
                input: `Analyze the ${targetLanguage} word "${surfaceForm}"${sentence ? ` in this sentence: "${sentence}"` : ''}.
Return its dictionary/lemma form, standard romanization where applicable, IPA pronunciation, beginner-friendly pronunciation guide, concise phonetic notes, ${nativeLanguage} meaning, grammatical word type, and one natural example sentence with translation.
Pronunciation rules: ${getPronunciationRules(targetLanguage)}`,
                response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: {
                        type: 'object',
                        properties: {
                            targetWord: { type: 'string' },
                            dictionaryForm: { type: 'string' },
                            surfaceForm: { type: 'string' },
                            romanization: { type: ['string', 'null'] },
                            pronunciationGuide: { type: 'string' },
                            phoneticNotes: { type: 'string' },
                            ipa: { type: 'string' },
                            nativeTranslation: { type: 'string' },
                            wordType: { type: 'string' },
                            exampleTarget: { type: 'string' },
                            exampleTranslation: { type: 'string' },
                            usageNote: { type: 'string' },
                        },
                        required: [
                            'targetWord',
                            'dictionaryForm',
                            'surfaceForm',
                            'ipa',
                            'pronunciationGuide',
                            'phoneticNotes',
                            'nativeTranslation',
                            'wordType',
                            'exampleTarget',
                            'exampleTranslation',
                            'usageNote',
                        ],
                    },
                },
            }), config.models.text);
            const parsed = JSON.parse(interaction.output_text || '{}');
            const dictionaryForm = parsed.dictionaryForm || parsed.koreanWord || parsed.targetWord;
            const translation = parsed.nativeTranslation || parsed.englishMeaning;
            if (dictionaryForm && translation) {
                const exampleTarget = parsed.exampleTarget || parsed.exampleKorean;
                const exampleTranslation = parsed.exampleTranslation || parsed.exampleEnglish;
                const audio = await resolveAudioUrl(dictionaryForm, targetLanguage, includeAudio);
                const payload = addTargetLanguageAliases({
                    koreanWord: dictionaryForm,
                    surfaceForm: parsed.surfaceForm || surfaceForm,
                    romanization: parsed.romanization ?? (targetLanguage === 'Korean' || targetLanguage === 'Japanese' || targetLanguage === 'Mandarin' || targetLanguage === 'Thai' ? romanizeKorean(dictionaryForm) : null),
                    pronunciationGuide: parsed.pronunciationGuide || '',
                    phoneticNotes: parsed.phoneticNotes || '',
                    ipa: parsed.ipa || (targetLanguage === 'Korean' ? approximateKoreanIpa(dictionaryForm) : ''),
                    pronunciationAudioUrl: audio.pronunciationAudioUrl,
                    audioBase64: audio.audioBase64,
                    audioMimeType: audio.audioMimeType,
                    englishMeaning: translation,
                    wordType: parsed.wordType || 'Word',
                    exampleKorean: exampleTarget || sentence || surfaceForm,
                    exampleEnglish: exampleTranslation || '',
                    usageNote: parsed.usageNote || '',
                    cached: false,
                }, targetLanguage);
                persistVocabulary(cacheKey, payload);
                return payload;
            }
        }
        catch (err) {
            if (err instanceof GeminiRateLimitError)
                throw err;
            console.warn('[vocabLookup] Gemini lookup fallback triggered:', err.message);
        }
    }
    // 2. Check existing user vocabulary bank
    if (input.userId) {
        const existingList = await store.listVocabulary(input.userId, { targetLanguage });
        const match = existingList.find((v) => v.wordOrPhrase.toLowerCase() === surfaceForm.toLowerCase() ||
            (v.koreanWord || '').toLowerCase() === surfaceForm.toLowerCase());
        if (match) {
            const payload = addTargetLanguageAliases({
                koreanWord: match.koreanWord || match.wordOrPhrase,
                surfaceForm,
                romanization: match.romanization ?? (targetLanguage === 'French' || targetLanguage === 'Spanish' ? null : romanizeKorean(match.koreanWord || match.wordOrPhrase)),
                pronunciationGuide: match.pronunciationGuide || '',
                phoneticNotes: match.phoneticNotes || '',
                ipa: match.ipa || approximateKoreanIpa(match.koreanWord || match.wordOrPhrase),
                pronunciationAudioUrl: match.pronunciationAudioUrl || match.audioUrl || '',
                englishMeaning: match.englishMeaning || match.nativeTranslation,
                wordType: match.wordType || capitalizeWordType(match.partOfSpeech),
                exampleKorean: match.exampleKorean || match.contextSentence || sentence || surfaceForm,
                exampleEnglish: match.exampleEnglish || '',
                usageNote: 'Matched from your vocabulary bank.',
                cached: false,
            }, targetLanguage);
            persistVocabulary(cacheKey, payload);
            return payload;
        }
    }
    // 3. Built-in Korean dictionary + particle stripping + Hangul romanization fallback
    const direct = KOREAN_MINI_DICT[surfaceForm];
    if (direct) {
        const payload = addTargetLanguageAliases({
            koreanWord: direct.lemma,
            surfaceForm,
            romanization: direct.romanization,
            pronunciationGuide: '',
            phoneticNotes: direct.ipa,
            ipa: direct.ipa,
            pronunciationAudioUrl: '',
            englishMeaning: direct.meaning,
            wordType: direct.wordType,
            exampleKorean: direct.exampleKorean,
            exampleEnglish: direct.exampleEnglish,
            usageNote: direct.lemma !== surfaceForm ? `Base form of "${surfaceForm}"` : '',
            cached: false,
        }, targetLanguage);
        persistVocabulary(cacheKey, payload);
        return payload;
    }
    const { stem, particle } = stripCommonSuffix(surfaceForm);
    const stemMatch = KOREAN_MINI_DICT[stem];
    if (stemMatch) {
        const payload = addTargetLanguageAliases({
            koreanWord: stemMatch.lemma,
            surfaceForm,
            romanization: romanizeKorean(surfaceForm),
            pronunciationGuide: '',
            phoneticNotes: '',
            ipa: approximateKoreanIpa(surfaceForm),
            pronunciationAudioUrl: '',
            englishMeaning: `${stemMatch.meaning}${particle ? ` (+ particle -${particle})` : ''}`,
            wordType: stemMatch.wordType,
            exampleKorean: stemMatch.exampleKorean,
            exampleEnglish: stemMatch.exampleEnglish,
            usageNote: particle ? `Root "${stemMatch.lemma}" with particle "-${particle}"` : '',
            cached: false,
        }, targetLanguage);
        persistVocabulary(cacheKey, payload);
        return payload;
    }
    const isKorean = targetLanguage === 'Korean';
    const hasRomanization = !['French', 'Spanish'].includes(targetLanguage);
    const rom = isKorean ? romanizeKorean(stem || surfaceForm) : hasRomanization ? '' : null;
    const ipa = isKorean ? approximateKoreanIpa(stem || surfaceForm) : '';
    const payload = addTargetLanguageAliases({
        koreanWord: stem || surfaceForm,
        surfaceForm,
        romanization: rom,
        pronunciationGuide: '',
        phoneticNotes: ipa,
        ipa,
        pronunciationAudioUrl: '',
        englishMeaning: isKorean
            ? `Korean ${particle ? `word + "-${particle}"` : 'term'} (${rom})`
            : `${targetLanguage} term "${surfaceForm}"`,
        wordType: particle ? 'Noun' : 'Phrase',
        exampleKorean: sentence || surfaceForm,
        exampleEnglish: '',
        usageNote: particle
            ? `Detected particle "-${particle}" attached to "${stem}". Configure GEMINI_API_KEY for full contextual AI definitions.`
            : 'Configure GEMINI_API_KEY for full contextual AI definitions and native TTS audio.',
        cached: false,
    }, targetLanguage);
    persistVocabulary(cacheKey, payload);
    return payload;
}
function capitalizeWordType(raw) {
    if (!raw)
        return 'Word';
    return raw.charAt(0).toUpperCase() + raw.slice(1);
}
