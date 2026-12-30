import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Settings2, Sparkles, Volume2 } from 'lucide-react';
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
  onSelectTool,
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
    <div ref={containerRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="z-10 flex shrink-0 items-center justify-between border-b border-stone-900/[0.06] bg-[#FAF6EE] px-4 py-1.5">
        <span className="hidden text-xs text-stone-500 sm:inline">Tap a word to explore its meaning</span>
        <div className="ml-auto flex items-center gap-1">
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-600 hover:bg-white [&::-webkit-details-marker]:hidden">
              Coach
            </summary>
            <div className="absolute left-0 top-full z-30 mt-1 grid w-52 gap-1 rounded-xl border border-stone-900/10 bg-white p-1.5 shadow-lg">
              {[{ id: 'shadow', label: 'Pronunciation coach', icon: Sparkles }].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={(event) => {
                    onSelectTool?.(id);
                    event.currentTarget.closest('details').open = false;
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-600 hover:bg-amber-50 hover:text-amber-900"
                >
                  <Icon className="h-3.5 w-3.5" />{label}
                </button>
              ))}
            </div>
          </details>
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-600 hover:bg-white [&::-webkit-details-marker]:hidden">
              <Settings2 className="h-3.5 w-3.5" /> Display
            </summary>
            <div className="absolute right-0 top-full z-30 mt-1 w-[min(90vw,22rem)] rounded-xl border border-stone-900/10 bg-white p-3 shadow-lg">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-stone-400">Translation</p>
              <div className="flex gap-1 rounded-lg bg-stone-100 p-1">
                {[
                  { id: 'show', label: 'Show', icon: Eye },
                  { id: 'blur', label: 'Blur', icon: Settings2 },
                  { id: 'hide', label: 'Hide', icon: EyeOff },
                ].map((mode) => {
                  const Icon = mode.icon;
                  const active = translationMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setTranslationMode(mode.id)}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold transition ${active ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
                      title={mode.id === 'blur' ? 'Blur until tapped' : mode.id === 'hide' ? 'Hide translations' : `Show ${supportLanguage} translation`}
                    >
                      <Icon className="h-3 w-3" />{mode.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-pressed={showPronunciation}
                onClick={() => setShowPronunciation((show) => !show)}
                className="mt-2 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
              >
                Pronunciation guide {showPronunciation ? 'on' : 'off'}
              </button>
              <p className="mb-1 mt-2 text-[10px] font-bold uppercase tracking-wide text-stone-400">Quick prompts</p>
              <div className="flex flex-wrap gap-1.5">
                {['Speak more slowly', 'Use simpler words', 'Make it more challenging', 'Explain in English', 'Stop translating everything', 'Give me a hint'].map((command) => (
                  <button key={command} type="button" onClick={() => onSendPrompt?.(command)} className="rounded-full bg-[#FAF6EE] px-2.5 py-1.5 text-[11px] text-stone-700 hover:bg-amber-100">
                    {command}
                  </button>
                ))}
              </div>
            </div>
          </details>
        </div>
      </div>

      {/* Live Bilingual Transcript Stream */}
      <div
        ref={transcriptScrollRef}
        onScroll={handleTranscriptScroll}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5"
        aria-label="Live bilingual conversation transcript"
      >
        {captions.length === 0 && (
          <div className="mx-auto w-full max-w-3xl rounded-2xl border border-stone-900/[0.08] bg-[#FFFDF8] p-5 text-sm text-stone-600">
            <p className="font-semibold text-stone-900">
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
                    className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-amber-900 ring-1 ring-stone-900/[0.08] hover:bg-amber-50"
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
                className={`max-w-[min(92%,75ch)] rounded-2xl px-4 py-3 transition sm:px-5 sm:py-4 ${
                  isUser
                      ? 'bg-[#FDF3D7] text-[#1F1C18]'
                      : 'border border-stone-900/[0.08] bg-white text-[#1F1C18]'
                }`}
              >
                {/* Primary target-language text */}
                <p
                  ref={(element) => {
                    if (element) captionElementsRef.current.set(turn.id, element);
                    else captionElementsRef.current.delete(turn.id);
                  }}
                  className="text-lg font-medium leading-relaxed tracking-tight md:text-xl"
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
                              ? `rounded-md hover:bg-amber-200/70 ${
                                    collected ? 'bg-amber-200/80' : ''
                                }`
                                : `rounded-md hover:bg-amber-100 hover:text-stone-950 ${
                                    collected ? 'bg-amber-50 text-amber-950' : ''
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
                  <p className={`mt-1 text-xs leading-snug opacity-70 ${                  isUser ? 'text-amber-900/70' : 'text-amber-800'}`}>
                    {turn.pronunciationGuide}
                  </p>
                )}

                {/* Keep the support-language translation visually secondary. */}
                {translationMode !== 'hide' && (supportText || !turn.isFinal) && (
                  <p
                    onClick={() => translationMode === 'blur' && toggleRevealTurn(turn.id)}
                    className={`mt-1.5 text-xs leading-snug opacity-65 transition ${
                      isUser ? 'text-stone-600' : 'text-stone-500'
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
              <aside key={`${turn.id}-correction-${index}`} className="mt-2 max-w-[min(92%,75ch)] rounded-full bg-amber-50 px-3 py-1.5 text-xs text-amber-950">
                <span className="mr-1.5">💡</span><span className="font-semibold">A natural way to say it:</span> {card.recastCorrection}
              </aside>
            ))}

              <div className="mt-1 flex items-center gap-2 px-1 text-[10px] text-stone-400">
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
                  className="inline-flex items-center gap-1 font-medium text-amber-800 hover:text-amber-950"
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
