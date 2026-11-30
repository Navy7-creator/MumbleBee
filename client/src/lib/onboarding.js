import { getClientLanguageMeta, LANGUAGES } from './languages';

export const CORE_LANGUAGE_OPTIONS = [
  { code: 'Spanish', label: 'Spanish', flag: '🇪🇸', nativeLabel: 'Español' },
  { code: 'French', label: 'French', flag: '🇫🇷', nativeLabel: 'Français' },
  { code: 'Korean', label: 'Korean', flag: '🇰🇷', nativeLabel: '한국어' },
  { code: 'Mandarin', label: 'Mandarin Chinese', flag: '🇨🇳', nativeLabel: '中文' },
  { code: 'Japanese', label: 'Japanese', flag: '🇯🇵', nativeLabel: '日本語' },
  { code: 'Thai', label: 'Thai', flag: '🇹🇭', nativeLabel: 'ภาษาไทย' },
];

export const FOCUS_TRACKS = {
  Spanish: ['Spanish-Language Shows & Music', 'Travel, Food & Culture', 'Everyday Conversation'],
  French: ['French Cinema & Music', 'Food, Fashion & Travel', 'Everyday Conversation'],
  Korean: [
    'K-Dramas & Variety Shows',
    'K-Pop & Fan Culture',
    'Everyday Seoul Street Talk',
    'Business & Study',
    'Everyday Conversation & Travel',
  ],
  Mandarin: [
    'C-Dramas & Historical/Modern Series',
    'Donghua & Gaming',
    'Daily Life & Food',
    'Business Mandarin',
    'Everyday Conversation & Travel',
  ],
  Japanese: [
    'Anime & Manga',
    'J-Dramas & Variety',
    'Travel & Daily Conversation',
    'JLPT / Study',
    'Everyday Conversation & Travel',
  ],
  Thai: [
    'Thai BL & GL Dramas',
    'T-Pop & Variety Shows',
    'Street Food & Travel',
    'Casual Everyday Thai',
    'Everyday Conversation & Travel',
  ],
};

export const TUTOR_NAME_PRESETS = {
  Spanish: ['Mateo', 'Lucía', 'Sofía', 'Diego'],
  French: ['Camille', 'Jules', 'Amélie', 'Noah'],
  Korean: ['Minji', 'Jihoon', 'Ari', 'Haneul'],
  Mandarin: ['Mei', 'Leo', 'Xiaoyu', 'Yun'],
  Japanese: ['Hana', 'Ren', 'Sora', 'Yuki'],
  Thai: ['Mali', 'Ninth', 'Tawan', 'Dao'],
};

export const TUTOR_PERSONALITIES = [
  {
    id: 'warm_encouraging',
    title: 'Warm & Encouraging Bestie',
    detail: 'Patient, playful, and always in your corner.',
    icon: '💛',
  },
  {
    id: 'witty_playful',
    title: 'Witty & Playful Banter',
    detail: 'Quick jokes, gentle teasing, big energy.',
    icon: '✨',
  },
  {
    id: 'chill_local',
    title: 'Chill & Casual Local',
    detail: 'Relaxed conversation and natural slang.',
    icon: '🍵',
  },
  {
    id: 'structured_coach',
    title: 'Structured & Clear Coach',
    detail: 'Focused practice with calm, clear guidance.',
    icon: '📚',
  },
];

export const SPEAKING_PACES = [
  { value: 0.75, title: 'Slow & Clear', description: '0.75×' },
  { value: 1, title: 'Natural Casual', description: '1.0×' },
  { value: 1.15, title: 'Fast Native', description: '1.15×' },
];

export function getFocusTracks(language) {
  return FOCUS_TRACKS[language] || ['Everyday Conversation & Travel'];
}

export function getTutorNamePresets(language) {
  return TUTOR_NAME_PRESETS[language] || [getClientLanguageMeta(language).tutorName];
}

export function getMoreLanguageOptions() {
  const coreCodes = new Set(CORE_LANGUAGE_OPTIONS.map((item) => item.code));
  return LANGUAGES.filter((language) => !coreCodes.has(language.code)).map((language) => ({
    code: language.code,
    label: language.label,
    flag: language.flag,
    nativeLabel: language.nativeLabel,
  }));
}
