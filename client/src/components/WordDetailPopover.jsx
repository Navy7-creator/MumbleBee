import React, { useEffect, useRef } from 'react';
import { Check, Loader2, Volume2, X } from 'lucide-react';
import { speakPhrase } from '@/lib/audioEngine';

const WORD_TYPE_STYLES = {
  noun: 'bg-sky-50 text-sky-700 ring-sky-200',
  verb: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  adjective: 'bg-amber-50 text-amber-800 ring-amber-200',
  adverb: 'bg-violet-50 text-violet-700 ring-violet-200',
  particle: 'bg-rose-50 text-rose-700 ring-rose-200',
  expression: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  phrase: 'bg-slate-100 text-slate-700 ring-slate-200',
};

function getWordTypeStyle(wordType) {
  const key = (wordType || '').toLowerCase();
  return WORD_TYPE_STYLES[key] || 'bg-indigo-50 text-indigo-700 ring-indigo-200';
}

export function WordDetailPopover({
  anchorRect,
  containerRect,
  wordData,
  loading,
  error,
  clickedWord,
  targetLanguage = 'Korean',
  supportLanguage = 'English',
  bcp47 = 'ko-KR',
  playbackRate = 1.0,
  onClose,
}) {
  const cardRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e) => {
      if (cardRef.current && !cardRef.current.contains(e.target)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [onClose]);

  if (!anchorRect && !loading && !wordData) return null;

  // Compute anchored position inside the transcript container so it stays near the word and never clips
  const cardWidth = 310;
  let topPx = 12;
  let leftPx = 12;

  if (anchorRect && containerRect) {
    const relTop = anchorRect.bottom - containerRect.top + 8;
    const relLeft = anchorRect.left - containerRect.left;
    const maxLeft = Math.max(8, containerRect.width - cardWidth - 8);
    leftPx = Math.min(Math.max(8, relLeft - 24), maxLeft);

    // Flip above the word if too close to the bottom of the container
    const estimatedHeight = 250;
    if (relTop + estimatedHeight > containerRect.height && anchorRect.top - containerRect.top > estimatedHeight) {
      topPx = Math.max(8, anchorRect.top - containerRect.top - estimatedHeight - 8);
    } else {
      topPx = Math.max(8, Math.min(relTop, Math.max(8, containerRect.height - 160)));
    }
  }

  const targetWord = wordData?.targetWord || wordData?.dictionaryForm || wordData?.koreanWord || clickedWord;
  const dictionaryForm = wordData?.dictionaryForm || wordData?.koreanWord || targetWord;
  const meaning = wordData?.nativeTranslation || wordData?.supportTranslation || wordData?.englishMeaning;
  const exampleTarget = wordData?.exampleTarget || wordData?.exampleKorean;
  const exampleTranslation = wordData?.exampleTranslation || wordData?.exampleEnglish;

  const handleSpeak = () => {
    const textToSpeak = targetWord || wordData?.surfaceForm || clickedWord;
    if (!textToSpeak) return;
    void speakPhrase(textToSpeak, {
      rate: playbackRate,
      lang: bcp47,
      targetLanguage,
      audioBase64: wordData?.audioBase64,
      audioUrl: wordData?.pronunciationAudioUrl,
    });
  };

  const showSurfaceBadge =
    wordData?.surfaceForm &&
    dictionaryForm &&
    wordData.surfaceForm !== dictionaryForm;

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Vocabulary word details"
      style={{ top: `${topPx}px`, left: `${leftPx}px`, width: `${cardWidth}px` }}
      className="absolute z-40 rounded-2xl border border-indigo-200/90 bg-white/98 p-3.5 text-xs text-slate-800 shadow-xl ring-1 ring-slate-900/5 backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-lg font-bold tracking-tight text-slate-950">
            {targetWord}
          </span>
          {showSurfaceBadge && (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
              Dictionary form: {dictionaryForm}
            </span>
          )}
          {wordData?.wordType && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${getWordTypeStyle(wordData.wordType)}`}
            >
              {wordData.wordType}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close word card"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-indigo-700">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Looking up &ldquo;{clickedWord}&rdquo;...</span>
        </div>
      ) : error ? (
        <p className="mt-2 rounded-xl bg-rose-50 px-2.5 py-2 text-rose-700">{error}</p>
      ) : (
        wordData && (
          <div className="mt-1.5 space-y-2.5">
            {/* Standard romanization, natural pronunciation guide, IPA, and audio */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5">
              <div className="min-w-0">
                {wordData.romanization && (
                  <p className="font-semibold text-indigo-700"><span className="mr-1 text-[9px] font-bold uppercase text-slate-400">Romanization</span>{wordData.romanization}</p>
                )}
                {wordData.pronunciationGuide && (
                  <p className="mt-0.5 text-xs font-semibold text-amber-800"><span className="mr-1 text-[9px] font-bold uppercase text-slate-400">Say it</span>{wordData.pronunciationGuide}</p>
                )}
                {wordData.ipa && (
                  <p className="font-mono text-[11px] text-slate-500">/{wordData.ipa}/</p>
                )}
              </div>
              <button
                type="button"
                onClick={handleSpeak}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm hover:bg-indigo-700"
                title="Listen to native pronunciation"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Listen
              </button>
            </div>
            {wordData.phoneticNotes && (
              <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">{wordData.phoneticNotes}</p>
            )}

            {/* Meaning in the learner's support language */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {supportLanguage} meaning
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">
                {meaning}
              </p>
              {wordData.usageNote && (
                <p className="mt-0.5 text-[11px] text-slate-500">{wordData.usageNote}</p>
              )}
            </div>

            {/* Example Sentence */}
            {exampleTarget && (
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Example
                </p>
                <p className="mt-0.5 text-sm font-medium text-slate-900">
                  {exampleTarget}
                </p>
                {exampleTranslation && (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {exampleTranslation}
                  </p>
                )}
              </div>
            )}

            {/* Zero-friction Auto-Collection Indicator */}
            <div className="flex items-center justify-between pt-0.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <Check className="h-3 w-3" />
                Saved to Session Words ✓
              </span>
              {wordData.cached && (
                <span className="text-[10px] text-slate-400">Instant cache</span>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}
