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
  const [isMobile, setIsMobile] = React.useState(() => window.matchMedia('(max-width: 639px)').matches);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const updateViewport = () => setIsMobile(mediaQuery.matches);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e) => {
      if (cardRef.current && !cardRef.current.contains(e.target)) {
        onClose();
      }
    };
    mediaQuery.addEventListener('change', updateViewport);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      mediaQuery.removeEventListener('change', updateViewport);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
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

  const targetWord = wordData?.surfaceForm || wordData?.targetWord || wordData?.dictionaryForm || wordData?.koreanWord || clickedWord;
  const dictionaryForm = wordData?.dictionaryForm || wordData?.koreanWord || targetWord;
  const partOfSpeech = wordData?.partOfSpeech || wordData?.wordType;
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

  const showSurfaceBadge = dictionaryForm && dictionaryForm !== targetWord;

  const card = (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Vocabulary word details"
      aria-modal={isMobile}
      style={isMobile ? undefined : { top: `${topPx}px`, left: `${leftPx}px`, width: `${cardWidth}px` }}
      className="fixed inset-x-0 bottom-0 z-50 max-h-[78dvh] overflow-y-auto rounded-t-3xl border border-stone-900/10 bg-[#FFFDF8] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm text-stone-800 shadow-[0_-12px_40px_rgba(40,32,20,0.18)] sm:absolute sm:inset-auto sm:z-40 sm:max-h-[min(80vh,34rem)] sm:overflow-y-auto sm:rounded-2xl sm:border-stone-900/10 sm:bg-white sm:p-4 sm:text-xs sm:shadow-xl"
    >
      <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300 sm:hidden" />
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xl font-bold tracking-tight text-stone-950">
            {targetWord}
          </span>
          {showSurfaceBadge && (
            <span className="rounded-md bg-stone-100 px-2 py-1 text-[10px] font-medium text-stone-600">
              Lemma: {dictionaryForm}
            </span>
          )}
          {partOfSpeech && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${getWordTypeStyle(partOfSpeech)}`}
            >
              {partOfSpeech}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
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
          <div className="mt-2 space-y-3">
            {/* Standard romanization, natural pronunciation guide, IPA, and audio */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6EE] px-3 py-2">
              <div className="min-w-0">
                {wordData.romanization && (
                  <p className="font-semibold text-amber-900"><span className="mr-1 text-[9px] font-bold uppercase text-stone-400">Romanization</span>{wordData.romanization}</p>
                )}
                {(wordData.pronunciationGuide || wordData.pronunciation_guide) && (
                  <p className="mt-0.5 text-xs font-semibold text-amber-800"><span className="mr-1 text-[9px] font-bold uppercase text-stone-400">Say it</span>{wordData.pronunciationGuide || wordData.pronunciation_guide}</p>
                )}
                {wordData.ipa && (
                  <p className="font-mono text-[11px] text-stone-500">/{wordData.ipa}/</p>
                )}
              </div>
              <button
                type="button"
                onClick={handleSpeak}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full bg-stone-900 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-stone-700"
                title="Listen to native pronunciation"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Listen
              </button>
            </div>
            {wordData.phoneticNotes && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950">{wordData.phoneticNotes}</p>
            )}

            {/* Meaning in the learner's support language */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                {supportLanguage} meaning
              </p>
              <p className="mt-0.5 text-base font-semibold text-stone-900">
                {meaning}
              </p>
              {wordData.usageNote && (
                <p className="mt-0.5 text-xs text-stone-500">{wordData.usageNote}</p>
              )}
            </div>

            {/* Example Sentence */}
            {exampleTarget && (
              <div className="rounded-xl border border-stone-900/[0.08] bg-[#FFFDF8] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Example
                </p>
                <p className="mt-0.5 text-sm font-medium text-stone-900">
                  {exampleTarget}
                </p>
                {exampleTranslation && (
                  <p className="mt-0.5 text-xs text-stone-500">
                    {exampleTranslation}
                  </p>
                )}
              </div>
            )}

            {/* Zero-friction Auto-Collection Indicator */}
            <div className="flex items-center justify-between pt-0.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <Check className="h-3 w-3" />
                Saved ✓
              </span>
              {wordData.cached && (
                <span className="text-[10px] text-stone-400">Instant cache</span>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );

  return (
    <>
      {isMobile && <button type="button" className="fixed inset-0 z-40 bg-stone-950/20" aria-label="Close word details" onClick={onClose} />}
      {card}
    </>
  );
}
