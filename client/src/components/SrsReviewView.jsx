import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Eye, Gauge, MessageSquare, Mic, RefreshCw, Sparkles, Volume2, WifiOff, } from 'lucide-react';
import { api } from '@/lib/api';
import { speakPhrase } from '@/lib/audioEngine';
import { getClientLanguageMeta } from '@/lib/languages';
import { getPendingOfflineReviews } from '@/lib/offlineDb';
import { useTutor } from './TutorProvider';
const SOURCE_BADGE = {
    voice_lookup: { label: 'Voice Lookup', style: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
    vision_lookup: { label: 'Camera Vision', style: 'bg-orange-50 text-orange-700 ring-orange-200' },
    conversation_new: { label: 'Tutor Chat', style: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    pronunciation_mistake: {
        label: 'Pronunciation',
        style: 'bg-rose-50 text-rose-700 ring-rose-200',
    },
    curriculum: { label: 'Curriculum', style: 'bg-slate-100 text-slate-700 ring-slate-200' },
};
export function SrsReviewView({ onReviewed }) {
    const { memoryVersion, openShadowCoach, setScreenContext, targetLanguage } = useTutor();
    const langMeta = getClientLanguageMeta(targetLanguage);
    const [queue, setQueue] = useState([]);
    const [showAll, setShowAll] = useState(false);
    const [revealed, setRevealed] = useState(false);
    const [recallInput, setRecallInput] = useState('');
    const [slowMode, setSlowMode] = useState(false);
    const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const loadQueue = async () => {
        setLoading(true);
        try {
            const [items, pending] = await Promise.all([
                api.getVocabulary({ dueOnly: !showAll }),
                getPendingOfflineReviews(),
            ]);
            setQueue(items);
            setPendingOfflineCount(pending.length);
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => {
        setScreenContext('Unified Spaced Repetition Queue');
    }, [setScreenContext]);
    useEffect(() => {
        setRevealed(false);
        setRecallInput('');
        void loadQueue();
    }, [showAll, memoryVersion, targetLanguage]);
    const currentCard = queue[0] || null;
    const handleRate = async (rating) => {
        if (!currentCard)
            return;
        await api.reviewVocabulary(currentCard.id, rating);
        setRevealed(false);
        setRecallInput('');
        onReviewed();
        await loadQueue();
    };
    const handleSyncOffline = async () => {
        const synced = await api.syncPendingOfflineReviews();
        setPendingOfflineCount(0);
        if (synced > 0) {
            onReviewed();
            await loadQueue();
        }
    };
    return (<div className="mx-auto max-w-3xl space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Unified Spaced Repetition Queue</h2>
          <p className="text-xs text-slate-500">
            Merges curriculum vocabulary with words captured live in Voice, Vision &amp; Shadowing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingOfflineCount > 0 && (<button type="button" onClick={() => void handleSyncOffline()} className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900">
              <WifiOff className="h-3.5 w-3.5"/>
              Sync {pendingOfflineCount} offline reviews
            </button>)}
          <button type="button" onClick={() => setSlowMode((s) => !s)} className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${slowMode
            ? 'bg-amber-100 text-amber-900 ring-amber-300'
            : 'bg-slate-50 text-slate-700 ring-slate-200'}`}>
            <Gauge className="h-3.5 w-3.5"/>
            {slowMode ? '0.75x' : '1.0x'}
          </button>
          <button type="button" onClick={() => setShowAll((v) => !v)} className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white">
            <RefreshCw className="h-3.5 w-3.5"/>
            {showAll ? 'Due Now Only' : 'Practice All Cards'}
          </button>
        </div>
      </div>

      {/* Review Card */}
      {loading ? (<div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading SRS queue...
        </div>) : !currentCard ? (<div className="rounded-3xl border border-emerald-200 bg-white p-10 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600"/>
          <h3 className="mt-3 text-lg font-bold text-slate-900">All due cards reviewed!</h3>
          <p className="mt-1 text-xs text-slate-500">
            Chat with your Tutor or snap a photo with Tutor Vision to capture new contextual cards, or switch to &ldquo;Practice All Cards&rdquo;.
          </p>
        </div>) : (<div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${SOURCE_BADGE[currentCard.sourceType].style}`}>
              {currentCard.sourceType === 'vision_lookup' && <Camera className="h-3.5 w-3.5"/>}
              {currentCard.sourceType === 'voice_lookup' && <Mic className="h-3.5 w-3.5"/>}
              {currentCard.sourceType === 'conversation_new' && (<MessageSquare className="h-3.5 w-3.5"/>)}
              {SOURCE_BADGE[currentCard.sourceType].label}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {queue.length} card{queue.length === 1 ? '' : 's'} remaining · Mastery{' '}
              {Math.round(currentCard.masteryScore * 100)}%
            </span>
          </div>

          <div className="my-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recall in {currentCard.targetLanguage} ({currentCard.partOfSpeech})
            </p>
            <h3 className="mt-2 text-3xl font-extrabold text-slate-900">
              {currentCard.nativeTranslation}
            </h3>

            <div className="mx-auto mt-5 max-w-md">
              <input type="text" value={recallInput} onChange={(e) => setRecallInput(e.target.value)} placeholder="Type or say it aloud before flipping..." className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center text-sm text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"/>
            </div>
          </div>

          {!revealed ? (<div className="flex justify-center gap-3">
              <button type="button" onClick={() => {
                    setRevealed(true);
                    void speakPhrase(currentCard.wordOrPhrase, {
                        rate: slowMode ? 0.75 : 1.0,
                        lang: langMeta.bcp47,
                    });
                }} className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800">
                <Eye className="h-4 w-4"/>
                Reveal Answer &amp; Hear Audio
              </button>
            </div>) : (<div className="space-y-5 border-t border-slate-100 pt-5">
              <div className="rounded-2xl bg-slate-50 p-4 text-center">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-2xl font-bold text-indigo-900">
                    {currentCard.wordOrPhrase}
                  </span>
                  <button type="button" onClick={() => void speakPhrase(currentCard.wordOrPhrase, {
                    rate: slowMode ? 0.75 : 1.0,
                    lang: langMeta.bcp47,
                })} className="rounded-full bg-white p-2 text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50">
                    <Volume2 className="h-4 w-4"/>
                  </button>
                  <button type="button" onClick={() => openShadowCoach(currentCard.wordOrPhrase)} className="rounded-full bg-orange-50 p-2 text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100" title="Speaking recall with Tutor">
                    <Mic className="h-4 w-4"/>
                  </button>
                </div>
                {currentCard.ipa && (<p className="mt-1 font-mono text-xs text-slate-500">/{currentCard.ipa}/</p>)}
                {currentCard.romanization && <p className="mt-1 text-sm font-semibold text-indigo-800">{currentCard.romanization}</p>}
                {currentCard.pronunciationGuide && <p className="mt-1 text-sm font-semibold text-amber-800">Say it: {currentCard.pronunciationGuide}</p>}
                {currentCard.phoneticNotes && <p className="mt-1 text-xs text-slate-500">{currentCard.phoneticNotes}</p>}
                <p className="mt-2.5 text-sm italic text-slate-700">
                  &ldquo;{currentCard.contextSentence}&rdquo;
                </p>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                {[
                    { rating: 'again', label: 'Again', cls: 'bg-rose-50 text-rose-800 ring-rose-200 hover:bg-rose-100' },
                    { rating: 'hard', label: 'Hard', cls: 'bg-amber-50 text-amber-800 ring-amber-200 hover:bg-amber-100' },
                    { rating: 'good', label: 'Good', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200 hover:bg-emerald-100' },
                    { rating: 'easy', label: 'Easy', cls: 'bg-indigo-50 text-indigo-800 ring-indigo-200 hover:bg-indigo-100' },
                ].map((btn) => (<button key={btn.rating} type="button" onClick={() => void handleRate(btn.rating)} className={`flex flex-col items-center rounded-2xl py-2.5 text-xs font-bold ring-1 transition ${btn.cls}`}>
                    <span>{btn.label}</span>
                    <span className="mt-0.5 text-[10px] font-medium opacity-80">
                      {currentCard.intervalPreviews?.[btn.rating] || ''}
                    </span>
                  </button>))}
              </div>
            </div>)}
        </div>)}

      {/* Tip Banner */}
      <div className="flex items-center gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-900">
        <Sparkles className="h-4 w-4 shrink-0 text-indigo-600"/>
        <span>
          Due words from this queue are automatically injected into {langMeta.tutorName}’s Tutor context so they weave naturally into voice chats.
        </span>
      </div>
    </div>);
}
