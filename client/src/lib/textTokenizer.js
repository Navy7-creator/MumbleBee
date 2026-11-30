const HANGUL_REGEX = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/;
const LEADING_PUNCT_REGEX = /^[¿¡.,!?;:"'()\[\]{}「」『』【】〈〉《》~·…—–\-，。！？、；：]+/u;
const TRAILING_PUNCT_REGEX = /[.,!?;:"'()\[\]{}「」『』【】〈〉《》~·…—–\-，。！？、；：]+$/u;

export function hasHangul(text) {
  return HANGUL_REGEX.test(text || '');
}

/**
 * Strips leading and trailing punctuation from a clicked token.
 */
export function stripTargetPunctuation(rawToken) {
  if (!rawToken) return '';
  return rawToken
    .replace(LEADING_PUNCT_REGEX, '')
    .replace(TRAILING_PUNCT_REGEX, '')
    .trim();
}

/**
 * Tokenizes a Korean (or mixed bilingual) sentence into eojeol/word tokens
 * while preserving exact whitespace and separating leading/trailing punctuation
 * so each word can be clicked cleanly without disrupting reading flow.
 */
export function tokenizeTargetSentence(sentence, locale = 'und') {
  if (!sentence || typeof sentence !== 'string') return [];

  const segments = typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter(locale, { granularity: 'word' }).segment(sentence)]
    : sentence.split(/(\s+)/).map((segment) => ({ segment, isWordLike: /\S/u.test(segment) }));

  const mergedSegments = [];
  for (let index = 0; index < segments.length; index += 1) {
    const item = segments[index];
    const punctuationOnly = /^[\p{P}\p{S}]+$/u.test(item.segment);
    if (!item.isWordLike && punctuationOnly) {
      const previous = mergedSegments[mergedSegments.length - 1];
      if (previous?.isWordLike && !/\s$/u.test(previous.segment)) {
        previous.segment += item.segment;
        continue;
      }
      const next = segments[index + 1];
      if (next?.isWordLike) {
        next.segment = item.segment + next.segment;
        continue;
      }
    }
    mergedSegments.push({ ...item });
  }

  return mergedSegments.map((item, index) => {
    const raw = item.segment;
    const leadingMatch = raw.match(LEADING_PUNCT_REGEX);
    const trailingMatch = raw.match(TRAILING_PUNCT_REGEX);
    const leadingPunct = leadingMatch ? leadingMatch[0] : '';
    const trailingPunct = trailingMatch ? trailingMatch[0] : '';
    const cleanWord = stripTargetPunctuation(raw);

    return {
      id: `tok-${index}`,
      raw,
      cleanWord,
      leadingPunct,
      trailingPunct,
      isWhitespace: /^\s+$/u.test(raw),
      isWord: Boolean(item.isWordLike) && cleanWord.length > 0,
      hasHangul: hasHangul(cleanWord),
    };
  });
}

export const stripKoreanPunctuation = stripTargetPunctuation;
export const tokenizeKoreanSentence = (sentence) => tokenizeTargetSentence(sentence, 'ko');
