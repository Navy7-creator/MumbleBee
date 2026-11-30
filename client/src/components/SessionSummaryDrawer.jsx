import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  Check,
  CheckCircle2,
  Layers,
  Loader2,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { speakPhrase } from '@/lib/audioEngine';
import { getClientLanguageMeta } from '@/lib/languages';
import { useTutor } from './TutorProvider';

export function SessionSummaryDrawer() {
  const {
    sessionId,
    sessionWords,
    captions,
    correctionCards,
    showSessionSummary,
    setShowSessionSummary,
    targetLanguage,
    bumpMemoryVersion,
    clearSession,
    setRequestedTab,
    setIsOpen,
  } = useTutor();

  const langMeta = getClientLanguageMeta(targetLanguage);
  const [selectedMap, setSelectedMap] = useState({});
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const getTargetWord = (word) => word.targetWord || word.koreanWord || word.wordOrPhrase;

  useEffect(() => {
    if (showSessionSummary) {
      const next = {};
      for (const w of sessionWords) {
        next[getTargetWord(w)] = true;
      }
      setSelectedMap(next);
      setSavedCount(null);
      setSaveError(null);
    }
  }, [showSessionSummary, sessionWords]);

  if (!showSessionSummary) return null;

  const selectedWords = sessionWords.filter((w) => selectedMap[getTargetWord(w)]);

  const toggleWord = (targetWord) => {
    setSelectedMap((prev) => ({ ...prev, [targetWord]: !prev[targetWord] }));
  };

  const handleGenerateFlashcards = async () => {
    if (selectedWords.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await api.saveVocabularyBatch({
        sessionId,
        targetLanguage,
        items: selectedWords.map((w) => {
          const targetWord = getTargetWord(w);
          return {
          wordOrPhrase: targetWord,
          koreanWord: targetWord,
          romanization: w.romanization || '',
          pronunciationGuide: w.pronunciationGuide || '',
          phoneticNotes: w.phoneticNotes || '',
          pronunciationAudioUrl: w.pronunciationAudioUrl || '',
          englishMeaning: w.nativeTranslation || w.supportTranslation || w.englishMeaning || targetWord,
          ipa: w.ipa || '',
          wordType: w.wordType || 'Word',
          exampleKorean: w.exampleTarget || w.exampleKorean || targetWord,
          exampleEnglish: w.exampleTranslation || w.exampleEnglish || '',
          status: 'learning',
          source: w.source === 'conversation_auto' ? 'conversation_auto' : 'transcript_click',
        }; }),
      });
      setSavedCount(res.savedCount ?? selectedWords.length);
      bumpMemoryVersion();
    } catch (err) {
      setSaveError(err.message || 'Failed to save flashcards.');
    } finally {
      setSaving(false);
    }
  };

  const handleGoToFlashcards = () => {
    setShowSessionSummary(false);
    setIsOpen(false);
    setRequestedTab('flashcards');
  };

  const handleClose = () => {
    setShowSessionSummary(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-summary-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-6 py-5 text-white">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
              <Sparkles className="h-3 w-3" />
              {captions.length} dialogue turn{captions.length === 1 ? '' : 's'} completed
            </div>
            <h2 id="session-summary-title" className="mt-2 text-lg font-bold">Conversation Review</h2>
            <p className="mt-0.5 text-xs text-slate-300">
              Select the {targetLanguage} words from your chat to add to your persistent flashcard deck.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close session summary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {(correctionCards.length > 0 || sessionWords.some((word) => word.pronunciationGuide || word.phoneticNotes)) && (
            <div className="mb-5 space-y-3">
              {correctionCards.length > 0 && (
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <h3 className="text-sm font-bold text-amber-950">Corrections &amp; grammar notes</h3>
                  {correctionCards.slice(-4).map((correction, index) => (
                    <div key={`${correction.userUtterance}-${index}`} className="mt-2 text-xs text-amber-900">
                      <p><span className="font-semibold">More natural:</span> {correction.recastCorrection}</p>
                      {correction.grammarNote && <p className="mt-0.5">{correction.grammarNote}</p>}
                    </div>
                  ))}
                </section>
              )}
              {sessionWords.some((word) => word.pronunciationGuide || word.phoneticNotes) && (
                <section className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
                  <h3 className="text-sm font-bold text-indigo-950">Pronunciation to revisit</h3>
                  {sessionWords.filter((word) => word.pronunciationGuide || word.phoneticNotes).slice(0, 5).map((word) => (
                    <p key={getTargetWord(word)} className="mt-1 text-xs text-indigo-900">
                      <span className="font-semibold">{getTargetWord(word)}:</span> {word.pronunciationGuide || word.ipa}
                      {word.phoneticNotes ? ` · ${word.phoneticNotes}` : ''}
                    </p>
                  ))}
                </section>
              )}
            </div>
          )}
          {sessionWords.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
              <BookMarked className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 font-semibold text-slate-800">
                No clicked or extracted words in this session yet
              </p>
              <p className="mt-1">
                During your next conversation, click any word in the live transcript to inspect it
                and queue it automatically for flashcards.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  {selectedWords.length} of {sessionWords.length} word
                  {sessionWords.length === 1 ? '' : 's'} selected
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const allSelected = selectedWords.length === sessionWords.length;
                    const next = {};
                    for (const w of sessionWords) next[getTargetWord(w)] = !allSelected;
                    setSelectedMap(next);
                  }}
                  className="font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  {selectedWords.length === sessionWords.length ? 'Deselect all' : 'Select all'}
                </button>
              </div>

              {sessionWords.map((word) => {
                const targetWord = getTargetWord(word);
                const checked = Boolean(selectedMap[targetWord]);
                return (
                  <div
                    key={targetWord}
                    onClick={() => toggleWord(targetWord)}
                    className={`flex cursor-pointer items-start justify-between gap-3 rounded-2xl border p-3.5 transition ${
                      checked
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-slate-200 bg-white opacity-70 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          checked
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-slate-900">
                            {targetWord}
                          </span>
                          {word.romanization && (
                            <span className="text-xs font-medium text-indigo-700">
                              {word.romanization}
                            </span>
                          )}
                          {word.pronunciationGuide && <span className="text-xs font-semibold text-amber-800">Say it: {word.pronunciationGuide}</span>}
                          {word.wordType && (
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                              {word.wordType}
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              word.source === 'transcript_click'
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {word.source === 'transcript_click' ? 'Clicked' : 'Auto-captured'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-semibold text-slate-800">
                          {word.nativeTranslation || word.supportTranslation || word.englishMeaning}
                        </p>
                        {(word.exampleTarget || word.exampleKorean) && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            {word.exampleTarget || word.exampleKorean}
                            {(word.exampleTranslation || word.exampleEnglish)
                              ? ` — ${word.exampleTranslation || word.exampleEnglish}`
                              : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void speakPhrase(targetWord, {
                          lang: langMeta.bcp47,
                          targetLanguage,
                          audioBase64: word.audioBase64,
                          audioUrl: word.pronunciationAudioUrl,
                        });
                      }}
                      className="shrink-0 rounded-full bg-white p-2 text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50"
                      title="Hear pronunciation"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {saveError && (
            <div className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {saveError}
            </div>
          )}

          {savedCount !== null && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>
                  Generated {savedCount} flashcard{savedCount === 1 ? '' : 's'} in your SRS deck!
                </span>
              </div>
              <button
                type="button"
                onClick={handleGoToFlashcards}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1 font-semibold text-white hover:bg-emerald-800"
              >
                Practice Flashcards
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={clearSession}
            className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
          >
            Start Fresh Chat
          </button>

          <div className="flex items-center gap-2">
            {savedCount !== null ? (
              <button
                type="button"
                onClick={handleGoToFlashcards}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                <Layers className="h-4 w-4" />
                Open Flashcard Deck
              </button>
            ) : (
              <button
                type="button"
                disabled={saving || selectedWords.length === 0}
                onClick={() => void handleGenerateFlashcards()}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Layers className="h-4 w-4" />
                    Generate Flashcards ({selectedWords.length})
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
