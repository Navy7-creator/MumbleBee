export const SUPPORTED_LANGUAGES = {
    Spanish: {
        code: 'Spanish',
        nativeLabel: 'Español',
        bcp47: 'es-ES',
        tutorName: 'Mateo',
        voiceName: 'Puck',
        themeTag: 'Café & Street Life',
        personaBrief: 'A warm, sharp Madrid-born bilingual friend who loves specialty coffee, tech, and street markets.',
        defaultShadowPhrase: '¿Me pones un café para llevar, por favor?',
    },
    Korean: {
        code: 'Korean',
        nativeLabel: '한국어',
        bcp47: 'ko-KR',
        tutorName: 'Minji',
        voiceName: 'Aoede',
        themeTag: 'Korean Culture & Everyday Life',
        personaBrief: 'A Seoul-based local who enjoys dramas, music, street food, and natural everyday conversation.',
        defaultShadowPhrase: '아이스 아메리카노 한 잔 주세요.',
    },
    French: {
        code: 'French',
        nativeLabel: 'Français',
        bcp47: 'fr-FR',
        tutorName: 'Camille',
        voiceName: 'Kore',
        themeTag: 'Boulangerie & Paris',
        personaBrief: 'A witty, relaxed Parisian bilingual friend who loves cinema, neighborhood bakeries, and natural spoken French (including everyday contractions like "t’as" or "c’est top").',
        defaultShadowPhrase: "Je voudrais un café crème à emporter, s'il vous plaît.",
    },
    Mandarin: {
        code: 'Mandarin',
        nativeLabel: '中文',
        bcp47: 'zh-CN',
        tutorName: 'Lin',
        voiceName: 'Fenrir',
        themeTag: 'Night Markets & Pinyin',
        personaBrief: 'A cheerful bilingual friend from Taipei/Shanghai who always keeps Mandarin tones crisp, pairs Hanzi with Pinyin on new lookups, and loves night-market food chats.',
        defaultShadowPhrase: '我要一杯半糖去冰的珍珠奶茶。',
    },
    Japanese: {
        code: 'Japanese',
        nativeLabel: '日本語',
        bcp47: 'ja-JP',
        tutorName: 'Kenji',
        voiceName: 'Charon',
        themeTag: 'Tokyo & Konbini',
        personaBrief: 'A friendly Tokyo bilingual friend who balances polite desu/masu with casual vibes, loves ramen and city walks, and keeps pitch/vowel length clear.',
        defaultShadowPhrase: 'ホットコーヒーを一つお願いします。',
    },
    Thai: {
        code: 'Thai',
        nativeLabel: 'ภาษาไทย',
        bcp47: 'th-TH',
        tutorName: 'Mali',
        voiceName: 'Aoede',
        themeTag: 'Street Food & Everyday Thai',
        personaBrief: 'A warm, relaxed Thai-speaking local who enjoys food stalls, travel, and natural everyday conversation.',
        defaultShadowPhrase: 'ขอกาแฟเย็นหนึ่งแก้วครับ/ค่ะ',
    },
};
export function getLanguageConfig(lang) {
    if (lang && lang in SUPPORTED_LANGUAGES) {
        return SUPPORTED_LANGUAGES[lang];
    }
    return SUPPORTED_LANGUAGES.Spanish;
}
