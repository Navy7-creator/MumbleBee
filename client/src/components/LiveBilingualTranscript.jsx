import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Sparkles, Volume2 } from 'lucide-react';
import { animate, splitText, stagger } from 'animejs';
import { api } from '@/lib/api';
import { speakPhrase } from '@/lib/audioEngine';
import { tokenizeTargetSentence } from '@/lib/textTokenizer';
import { WordDetailPopover } from './WordDetailPopover';

// Client-side memory cache for zero-latency re-opening of previously clicked words
const clientWordCache = new Map();

export function LiveBilingualTranscript({
  captions = [],
  correctionCards = [],
  targetLanguage = 'Korean',
  supportLanguage = 'English',
  tutorName = 'Minji',
  bcp47 = 'ko-KR',
  playbackRate = 1.0,
  quickChips = [],
  onSendPrompt,
  onWordInteracted,
  isWordInSession,
}) {
  const containerRef = useRef(null);
  const transcriptScrollRef = useRef(null);
  const endRef = useRef(null);
  const captionElementsRef = useRef(new Map());
  const splittersRef = useRef([]);
  const animatedCaptionIdsRef = useRef(new Set());

  // 'show' | 'blur' | 'hide'
  const [translationMode, setTranslationMode] = useState('show');
  const [showPronunciation, setShowPronunciation] = useState(true);
  const [revealedIds, setRevealedIds] = useState({});
  const [userScrolledAway, setUserScrolledAway] = useState(false);

  // Popover state
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [clickedWord, setClickedWord] = useState('');
  const [wordData, setWordData] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState(null);
  const [anchorRect, setAnchorRect] = useState(null);
  const [containerRect, setContainerRect] = useState(null);

  useEffect(() => {
    if (userScrolledAway) return;
    const scroller = transcriptScrollRef.current;
    if (!scroller) return;
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
  }, [captions, userScrolledAway]);

  const handleTranscriptScroll = () => {
    const scroller = transcriptScrollRef.current;
    if (!scroller) return;
    const distanceFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    setUserScrolledAway(distanceFromBottom > 80);
  };

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const turn of captions) {
      if (!turn.isFinal || animatedCaptionIdsRef.current.has(turn.id)) continue;
      const element = captionElementsRef.current.get(turn.id);
      if (!element) continue;
      const splitter = splitText(element, { words: true, accessible: true });
      splittersRef.current.push(splitter);
      animatedCaptionIdsRef.current.add(turn.id);
      animate(splitter.words, {
        opacity: [0, 1],
        translateY: [6, 0],
        delay: stagger(22),
        duration: 320,
        ease: 'out(3)',
      });
    }
  }, [captions]);

  useEffect(
    () => () => {
      for (const splitter of splittersRef.current) splitter.revert();
    },
    []
  );

  const handleWordClick = async (event, cleanWord, fullSentence) => {
    if (!cleanWord) return;
    event.stopPropagation();

    const targetRect = event.currentTarget.getBoundingClientRect();
    const hostRect = containerRef.current?.getBoundingClientRect() || null;
    setAnchorRect(targetRect);
    setContainerRect(hostRect);
    setClickedWord(cleanWord);
    setLookupError(null);
    setPopoverOpen(true);

    const cacheKey = `${targetLanguage.toLowerCase()}::${supportLanguage.toLowerCase()}::${cleanWord.toLowerCase()}`;
    const cached = clientWordCache.get(cacheKey);
    if (cached) {
      setWordData({ ...cached, cached: true });
      setLookupLoading(false);
      onWordInteracted?.(cached, 'transcript_click');
      return;
    }

    setLookupLoading(true);
    setWordData(null);
    try {
      const payload = await api.lookupVocab({
        word: cleanWord,
        sentence: fullSentence,
        targetLanguage,
        nativeLanguage: supportLanguage,
        includeAudio: true,
      });
      clientWordCache.set(cacheKey, payload);
      setWordData(payload);
      onWordInteracted?.(payload, 'transcript_click');
    } catch (err) {
      setLookupError(err.message || 'Could not look up word details.');
    } finally {
      setLookupLoading(false);
    }
  };

  const toggleRevealTurn = (turnId) => {
    setRevealedIds((prev) => ({ ...prev, [turnId]: !prev[turnId] }));
  };

  return (
    <div ref={containerRef} className="relative flex flex-1 flex-col overflow-hidden">
      {/* Immersion Subtitle Mode Toggle Bar */}
      <div className="flex items-center justify-between border-b border-slate-100 bg-white/90 px-3.5 py-2 text-[11px]">
        <span className="font-semibold text-slate-500">
          Tap a word for its meaning &amp; pronunciation
        </span>
        <div className="flex items-center gap-1 rounded-full bg-slate-100 p-0.5 font-semibold">
          {[
            { id: 'show', label: 'Show translation', icon: Eye },
            { id: 'blur', label: 'Blur translation', icon: Sparkles },
            { id: 'hide', label: 'Hide translation', icon: EyeOff },
          ].map((mode) => {
            const Icon = mode.icon;
            const active = translationMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setTranslationMode(mode.id)}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title={
                  mode.id === 'blur'
                    ? 'Blur translation until hover or tap'
                    : mode.id === 'hide'
                      ? 'Hide translation for pure immersion'
                      : `Show ${supportLanguage} translation underneath`
                }
              >
                <Icon className="h-3 w-3" />
                {mode.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-pressed={showPronunciation}
          onClick={() => setShowPronunciation((show) => !show)}
          className={`ml-2 rounded-full px-2.5 py-1 text-[10px] font-semibold ${showPronunciation ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-500'}`}
        >
          Pronunciation {showPronunciation ? 'on' : 'off'}
        </button>
      </div>

      <details className="border-b border-slate-100 bg-white px-3.5 py-2 text-[11px]">
        <summary className="w-fit cursor-pointer font-semibold text-indigo-700">Quick commands</summary>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {['Speak more slowly', 'Use simpler words', 'Make it more challenging', 'Explain in English', 'Stop translating everything', 'Give me a hint'].map((command) => (
            <button key={command} type="button" onClick={() => onSendPrompt?.(command)} className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 hover:bg-indigo-50 hover:text-indigo-800">
              {command}
            </button>
          ))}
        </div>
      </details>

      {/* Live Bilingual Transcript Stream */}
      <div
        ref={transcriptScrollRef}
        onScroll={handleTranscriptScroll}
        className="flex-1 space-y-3.5 overflow-y-auto p-3.5"
        aria-label="Live bilingual conversation transcript"
      >
        {captions.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">
              Live Transcript · {targetLanguage}
            </p>
            <p className="mt-1">
              Speak into your mic or try a starter prompt below. Your target language appears first,
              with the {supportLanguage} translation underneath. Click any word to collect it for flashcards.
            </p>
            {quickChips.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onSendPrompt?.(chip)}
                    className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {captions.map((turn) => {
          const primaryText = turn.targetText || turn.koreanText || turn.text || '';
          const supportText = turn.supportTranslation || turn.englishTranslation || '';
          const tokens = tokenizeTargetSentence(primaryText, bcp47);
          const isUser = turn.speaker === 'user';
          const isRevealed = Boolean(revealedIds[turn.id]);

          return (
            <div
              key={turn.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-4 py-3 shadow-xs transition ${
                  isUser
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200/90 bg-white text-slate-950'
                }`}
              >
                {/* Primary target-language text */}
                <p
                  ref={(element) => {
                    if (element) captionElementsRef.current.set(turn.id, element);
                    else captionElementsRef.current.delete(turn.id);
                  }}
                  className="text-lg font-medium leading-relaxed tracking-tight"
                >
                  {tokens.map((tok) => {
                    if (tok.isWhitespace) {
                      return <span key={tok.id}>{tok.raw}</span>;
                    }
                    if (!tok.isWord) {
                      return <span key={tok.id}>{tok.raw}</span>;
                    }
                    const collected = isWordInSession?.(tok.cleanWord);
                    return (
                      <span key={tok.id} className="inline">
                        {tok.leadingPunct}
                        <button
                          type="button"
                          onClick={(e) => void handleWordClick(e, tok.cleanWord, primaryText)}
                          className={`cursor-pointer rounded-md px-0.5 text-left transition ${
                            isUser
                              ? `hover:bg-white/20 hover:underline decoration-white/60 underline-offset-4 ${
                                  collected ? 'bg-white/15 underline decoration-emerald-300/80' : ''
                                }`
                              : `hover:bg-indigo-100/80 hover:text-indigo-950 hover:underline decoration-indigo-400/70 underline-offset-4 ${
                                  collected ? 'bg-emerald-50 text-emerald-900 underline decoration-emerald-400' : ''
                                }`
                          }`}
                          title={`Click for ${targetLanguage} meaning, pronunciation & audio`}
                        >
                          {tok.cleanWord}
                        </button>
                        {tok.trailingPunct}
                      </span>
                    );
                  })}
                  {!turn.isFinal && (
                    <span className="ml-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-400 align-middle" />
                  )}
                </p>

                {showPronunciation && turn.pronunciationGuide && (
                  <p className={`mt-1 text-xs leading-snug opacity-70 ${isUser ? 'text-slate-200' : 'text-indigo-700'}`}>
                    {turn.pronunciationGuide}
                  </p>
                )}

                {/* Keep the support-language translation visually secondary. */}
                {translationMode !== 'hide' && (supportText || !turn.isFinal) && (
                  <p
                    onClick={() => translationMode === 'blur' && toggleRevealTurn(turn.id)}
                    className={`mt-1.5 text-xs leading-snug opacity-65 transition ${
                      isUser ? 'text-slate-200' : 'text-slate-600'
                    } ${
                      translationMode === 'blur' && !isRevealed
                        ? 'cursor-pointer select-none blur-[4px] hover:blur-none'
                        : ''
                    }`}
                    title={translationMode === 'blur' ? 'Hover or tap to reveal translation' : undefined}
                  >
                    {supportText || 'Translating...'}
                  </p>
                )}
              </div>

            {isUser && correctionCards.filter((card) => primaryText.toLowerCase().includes((card.userUtterance || '').toLowerCase())).map((card, index) => (
              <aside key={`${turn.id}-correction-${index}`} className="mt-2 max-w-[92%] rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                <p className="font-bold">💡 Small correction</p>
                <p className="mt-1"><span className="font-semibold">Your sentence:</span> {card.userUtterance}</p>
                <p><span className="font-semibold">More natural:</span> {card.recastCorrection}</p>
                {card.grammarNote && <p className="mt-0.5 text-amber-800">{card.grammarNote}</p>}
              </aside>
            ))}

              <div className="mt-1 flex items-center gap-2 px-1 text-[10px] text-slate-400">
                <span className="font-medium">
                  {isUser ? 'You' : tutorName}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void speakPhrase(primaryText, {
                      rate: playbackRate,
                      lang: bcp47,
                      targetLanguage,
                      pcmChunksBase64: turn.audioChunksBase64,
                    })
                  }
                  className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800"
                >
                  <Volume2 className="h-3 w-3" />
                  Replay ({playbackRate}x)
                </button>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Floating Word Popover */}
      {popoverOpen && (
        <WordDetailPopover
          anchorRect={anchorRect}
          containerRect={containerRect}
          wordData={wordData}
          loading={lookupLoading}
          error={lookupError}
          clickedWord={clickedWord}
          targetLanguage={targetLanguage}
          supportLanguage={supportLanguage}
          bcp47={bcp47}
          playbackRate={playbackRate}
          onClose={() => setPopoverOpen(false)}
        />
      )}
    </div>
  );
}
