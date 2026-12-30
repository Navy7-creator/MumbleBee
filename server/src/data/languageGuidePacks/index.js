import { frenchGuidePack } from './french.js';
import { japaneseGuidePack } from './japanese.js';
import { koreanGuidePack } from './korean.js';
import { mandarinGuidePack } from './mandarin.js';
import { spanishGuidePack } from './spanish.js';
import { thaiGuidePack } from './thai.js';

export const LANGUAGE_GUIDE_PACKS = Object.freeze({
    Korean: koreanGuidePack,
    Japanese: japaneseGuidePack,
    Mandarin: mandarinGuidePack,
    Thai: thaiGuidePack,
    Spanish: spanishGuidePack,
    French: frenchGuidePack,
});

export const SUPPORTED_GUIDE_LANGUAGES = Object.freeze(Object.keys(LANGUAGE_GUIDE_PACKS));

export function getLanguageGuidePack(language) {
    return LANGUAGE_GUIDE_PACKS[language] || null;
}
