import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  Gauge,
  Layers,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { speakPhrase } from '@/lib/audioEngine';
import { getClientLanguageMeta } from '@/lib/languages';
import { useTutor } from './TutorProvider';

const STATUS_BADGES = {
  known: {
    label: 'Known',
    cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  },
  learning: {
    label: 'Learning',
    cls: 'bg-amber-50 text-amber-800 ring-amber-200',
  },
  difficult: {
    label: 'Difficult',
    cls: 'bg-rose-50 text-rose-700 ring-rose-200',
  },
};

export function FlashcardDeck({ onReviewed }) {
  const { memoryVersion, setScreenContext, targetLanguage, bumpMemoryVersion } = useTutor();
  const langMeta = getClientLanguageMeta(targetLanguage);

  const [cards, setCards] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'due' | 'difficult' | 'learning' | 'known'
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [slowMode, setSlowMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);

  const loadDeck = async () => {
    setLoading(true);
    try {
      const items = await api.getVocabulary({
        dueOnly: filter === 'due',
        status: ['difficult', 'learning', 'known'].includes(filter) ? filter : undefined,
      });
      setCards(items);
      setCurrentIndex(0);
      setFlipped(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setScreenContext('Flashcard Revision Deck');
  }, [setScreenContext]);

  useEffect(() => {
    void loadDeck();
  }, [filter, memoryVersion, targetLanguage]);

  const counts = useMemo(() => {
    const out = { total: cards.length, difficult: 0, learning: 0, known: 0 };
    for (const c of cards) {
      const st = c.status || 'learning';
      if (out[st] !== undefined) out[st] += 1;
    }
    return out;
  }, [cards]);

  const currentCard = cards[currentIndex] || cards[0] || null;

  const handlePlayAudio = (e) => {
    if (e) e.stopPropagation();
    if (!currentCard) return;
    const phrase = currentCard.targetWord || currentCard.koreanWord || currentCard.wordOrPhrase;
    void speakPhrase(phrase, {
      rate: slowMode ? 0.75 : 1.0,
      lang: langMeta.bcp47,
      targetLanguage,
      audioUrl: currentCard.pronunciationAudioUrl || currentCard.audioUrl,
    });
  };

  const handleTagStatus = async (status) => {
    if (!currentCard || updatingId) return;
    setUpdatingId(currentCard.id);
    try {
      const updated = await api.updateVocabularyStatus(currentCard.id, status);
      setCards((prev) => {
        const next = prev.map((c) => (c.id === currentCard.id ? { ...c, ...updated, status } : c));
        if (filter !== 'all' && filter !== status) {
          return next.filter((c) => c.id !== currentCard.id);
        }
        return next;
      });
      setFlipped(false);
      setCurrentIndex((idx) => (cards.length > 1 ? (idx + 1) % cards.length : 0));
      bumpMemoryVersion();
      onReviewed?.();
    } finally {
      setUpdatingId(null);
    }
  };

  const displayWord = currentCard?.targetWord || currentCard?.koreanWord || currentCard?.wordOrPhrase || '';
  const displayMeaning = currentCard?.nativeTranslation || currentCard?.englishMeaning || '';
  const displayWordType = currentCard?.wordType || currentCard?.partOfSpeech || 'Word';
  const displayExample = currentCard?.exampleTarget || currentCard?.exampleKorean || currentCard?.contextSentence || '';
  const displayExampleEn = currentCard?.exampleTranslation || currentCard?.exampleEnglish || '';
  const currentStatus = currentCard?.status || 'learning';
  const statusBadge = STATUS_BADGES[currentStatus] || STATUS_BADGES.learning;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Header & Filter Bar */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Interactive Flashcard Revision · {targetLanguage}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Review words collected from your live voice transcripts and SRS deck.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSlowMode((s) => !s)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${
                slowMode
                  ? 'bg-amber-100 text-amber-900 ring-amber-300'
                  : 'bg-slate-50 text-slate-700 ring-slate-200'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              {slowMode ? '0.75x Slow' : '1.0x Normal'}
            </button>
            <button
              type="button"
              onClick={() => void loadDeck()}
              className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="mt-4 flex flex-wrap gap-1.5 text-xs font-semibold">
          {[
            { id: 'all', label: 'All Cards' },
            { id: 'due', label: 'Due Now' },
            { id: 'difficult', label: 'Difficult' },
            { id: 'learning', label: 'Learning' },
            { id: 'known', label: 'Known' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-full px-3 py-1.5 transition ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Flashcard Stage */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Loading flashcards...
        </div>
      ) : !currentCard ? (
        <div className="rounded-3xl border border-emerald-200 bg-white p-10 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <h3 className="mt-3 text-lg font-bold text-slate-900">
            No flashcards in this filter!
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Switch to &ldquo;All Cards&rdquo; or chat with {langMeta.tutorName} and click words in the
            live transcript to build new flashcards.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-md">
          {/* Card Meta Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${statusBadge.cls}`}
              >
                {statusBadge.label}
              </span>
              {currentCard.source === 'transcript_click' && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  From Transcript Click
                </span>
              )}
            </div>
            <span className="text-xs font-medium text-slate-400">
              Card {currentIndex + 1} of {cards.length} · Mastery{' '}
              {Math.round((currentCard.masteryScore || 0) * 100)}%
            </span>
          </div>

          {/* Card Front (Always visible, large Korean word + Audio button) */}
          <div
            onClick={() => setFlipped((f) => !f)}
            className="my-6 cursor-pointer rounded-3xl border border-slate-100 bg-gradient-to-b from-slate-50/70 to-white p-8 text-center transition hover:border-indigo-200"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {flipped ? 'Card Front · Tap to toggle' : 'Card Front · Tap card or button to flip'}
            </p>
            <h3 className="mt-3 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
              {displayWord}
            </h3>

            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handlePlayAudio}
                className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                <Volume2 className="h-4 w-4" />
                Play Pronunciation ({slowMode ? '0.75x' : '1.0x'})
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setFlipped((f) => !f);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {flipped ? <RotateCcw className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {flipped ? 'Hide Back' : 'Flip Card'}
              </button>
            </div>
          </div>

          {/* Card Back */}
          {flipped && (
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <div className="rounded-2xl bg-indigo-50/50 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold capitalize text-indigo-700 ring-1 ring-indigo-200">
                    {displayWordType}
                  </span>
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    {currentCard.romanization && (
                      <span className="font-semibold text-indigo-900">
                        {currentCard.romanization}
                      </span>
                    )}
                    {currentCard.ipa && (
                      <span className="font-mono text-slate-500">/{currentCard.ipa}/</span>
                    )}
                  </div>
                </div>

                {currentCard.pronunciationGuide && (
                  <p className="mt-2 text-sm font-semibold text-amber-800">Say it: {currentCard.pronunciationGuide}</p>
                )}
                {currentCard.phoneticNotes && <p className="mt-1 text-xs text-slate-600">{currentCard.phoneticNotes}</p>}

                <p className="mt-3 text-xl font-bold text-slate-900">{displayMeaning}</p>

                {displayExample && (
                  <div className="mt-3 rounded-xl bg-white p-3.5 text-sm shadow-2xs">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <BookOpen className="h-3 w-3" />
                      Example Usage
                    </div>
                    <p className="mt-1 font-semibold text-slate-900">{displayExample}</p>
                    {displayExampleEn && (
                      <p className="mt-0.5 text-xs text-slate-500">{displayExampleEn}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Three Clear Mastery Controls: Known / Learning / Difficult */}
              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  disabled={Boolean(updatingId)}
                  onClick={() => void handleTagStatus('difficult')}
                  className="flex flex-col items-center rounded-2xl bg-rose-50 px-3 py-3 text-xs font-bold text-rose-800 ring-1 ring-rose-200 transition hover:bg-rose-100 disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Difficult
                  </span>
                  <span className="mt-0.5 text-[10px] font-medium opacity-80">
                    High-freq · {currentCard.intervalPreviews?.again || '10 min'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(updatingId)}
                  onClick={() => void handleTagStatus('learning')}
                  className="flex flex-col items-center rounded-2xl bg-amber-50 px-3 py-3 text-xs font-bold text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100 disabled:opacity-50"
                >
                  <span>Learning</span>
                  <span className="mt-0.5 text-[10px] font-medium opacity-80">
                    Active rotation · {currentCard.intervalPreviews?.good || '1 day'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(updatingId)}
                  onClick={() => void handleTagStatus('known')}
                  className="flex flex-col items-center rounded-2xl bg-emerald-50 px-3 py-3 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100 disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Known
                  </span>
                  <span className="mt-0.5 text-[10px] font-medium opacity-80">
                    Mastered · {currentCard.intervalPreviews?.easy || '3 days'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Future Practice Loop Notice */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-900">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" />
          <span>
            Words tagged <strong>Learning</strong> or <strong>Difficult</strong> automatically feed into{' '}
            {langMeta.tutorName}’s learner memory so they are woven organically into future {targetLanguage} conversations.
          </span>
        </div>
        {counts.total > 0 && (
          <span className="shrink-0 font-semibold text-indigo-700">
            {counts.difficult} difficult · {counts.learning} learning · {counts.known} known
          </span>
        )}
      </div>
    </div>
  );
}
