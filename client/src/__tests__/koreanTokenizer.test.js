import { describe, expect, it } from 'vitest';
import { hasHangul, stripTargetPunctuation, tokenizeTargetSentence } from '../lib/textTokenizer';

describe('Target-language Transcript Word Tokenizer', () => {
  it('strips leading and trailing punctuation cleanly', () => {
    expect(stripTargetPunctuation('기다리고!')).toBe('기다리고');
    expect(stripTargetPunctuation('"봄날처럼",')).toBe('봄날처럼');
    expect(stripTargetPunctuation('주세요.')).toBe('주세요');
  });

  it('tokenizes Korean sentences into clickable eojeol tokens while preserving spacing and punctuation', () => {
    const tokens = tokenizeTargetSentence('지금 카페에서 "봄날" 노래 나와요!', 'ko-KR');
    const words = tokens.filter((t) => t.isWord).map((t) => t.cleanWord);
    expect(words).toEqual(['지금', '카페에서', '봄날', '노래', '나와요']);

    const quoted = tokens.find((t) => t.cleanWord === '봄날');
    expect(quoted.hasHangul).toBe(true);
    expect(tokens.map((token) => token.raw).join('')).toBe('지금 카페에서 "봄날" 노래 나와요!');

    const last = tokens.find((t) => t.cleanWord === '나와요');
    expect(last.trailingPunct).toBe('!');
    expect(hasHangul(last.cleanWord)).toBe(true);
  });

  it.each([
    ['zh-CN', '我喜欢中文。', '中文'],
    ['ja-JP', '日本語を勉強します。', '日本語'],
    ['th-TH', 'ฉันอยากเรียนภาษาไทย', 'ภาษา'],
  ])('segments %s into clickable words', (locale, sentence, expectedWord) => {
    const tokens = tokenizeTargetSentence(sentence, locale);
    expect(tokens.some((token) => token.cleanWord.includes(expectedWord) && token.isWord)).toBe(true);
  });
});
