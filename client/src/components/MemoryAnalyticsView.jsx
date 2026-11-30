import React, { useEffect, useState } from 'react';
import { AlertTriangle, Brain, Database, Flame, HardDriveDownload, Plus, Sparkles, TrendingUp, Volume2, } from 'lucide-react';
import { api } from '@/lib/api';
import { speakPhrase } from '@/lib/audioEngine';
import { getClientLanguageMeta } from '@/lib/languages';
import { getOfflineLessons } from '@/lib/offlineDb';
import { useTutor } from './TutorProvider';
export function MemoryAnalyticsView({ profile, analytics, onProfileUpdated, }) {
    const { memoryVersion, setScreenContext, targetLanguage } = useTutor();
    const langMeta = getClientLanguageMeta(targetLanguage);
    const [vocab, setVocab] = useState([]);
    const [sourceFilter, setSourceFilter] = useState('all');
    const [newInterest, setNewInterest] = useState('');
    const [offlineDeckCount, setOfflineDeckCount] = useState(0);
    useEffect(() => {
        setScreenContext('Memory & Progress Analytics');
    }, [setScreenContext]);
    useEffect(() => {
        void (async () => {
            const [items, offline] = await Promise.all([
                api.getVocabulary(sourceFilter === 'all' ? undefined : { sourceType: sourceFilter }),
                getOfflineLessons(),
            ]);
            setVocab(items);
            setOfflineDeckCount(offline.length);
        })();
    }, [sourceFilter, memoryVersion, targetLanguage]);
    const handleAddInterest = async (e) => {
        e.preventDefault();
        if (!profile || !newInterest.trim())
            return;
        const updatedInterests = Array.from(new Set([...profile.interests, newInterest.trim()]));
        await api.updateProfile({ interests: updatedInterests });
        setNewInterest('');
        onProfileUpdated();
    };
    if (!profile || !analytics) {
        return (<div className="rounded-3xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading analytics &amp; memory...
      </div>);
    }
    return (<div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Daily Streak</span>
            <Flame className="h-4 w-4 text-orange-500"/>
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{analytics.streakDays} days</p>
          <p className="mt-1 text-xs text-slate-500">{analytics.totalXp} XP total earned</p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>CEFR Milestone</span>
            <TrendingUp className="h-4 w-4 text-indigo-600"/>
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{analytics.cefrLevel}</p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-indigo-600" style={{ width: `${analytics.cefrProgressPct}%` }}/>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {analytics.cefrProgressPct}% towards next band · {analytics.completedLessons}/
            {analytics.totalLessons} modules
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Words Captured</span>
            <Sparkles className="h-4 w-4 text-emerald-600"/>
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{analytics.totalWords}</p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.curriculumWords} Curriculum ·{' '}
            <span className="font-semibold text-emerald-700">
              {analytics.sidekickWords} Learned in Conversation
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Offline IndexedDB</span>
            <HardDriveDownload className="h-4 w-4 text-slate-700"/>
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{offlineDeckCount} decks</p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.dueWords} due SRS cards cached locally
          </p>
        </div>
      </div>

      {/* Skill Breakdown & Tier 3 Learner Profile */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
          <div className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-indigo-600"/>
            <h3 className="text-base font-bold text-slate-900">Skill Breakdown</h3>
          </div>
          {[
            ['Listening', analytics.skillScores.listening, 'bg-indigo-600'],
            ['Speaking', analytics.skillScores.speaking, 'bg-orange-500'],
            ['Reading', analytics.skillScores.reading, 'bg-emerald-600'],
            ['Writing', analytics.skillScores.writing, 'bg-slate-800'],
        ].map(([label, score, barColor]) => (<div key={label}>
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-slate-700">{label}</span>
                <span className="text-slate-900">{score}%</span>
              </div>
              <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${barColor}`} style={{ width: `${score}%` }}/>
              </div>
            </div>))}

          <div className="border-t border-slate-100 pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Learner Profile · Personal Interests (Guides Tutor Topics)
            </h4>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profile.interests.map((item) => (<span key={item} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-800">
                  {item}
                </span>))}
            </div>
            <form onSubmit={handleAddInterest} className="mt-3 flex gap-2">
              <input type="text" value={newInterest} onChange={(e) => setNewInterest(e.target.value)} placeholder="Add interest (e.g., cycling, cinema)..." className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"/>
              <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5"/> Add
              </button>
            </form>
          </div>
        </div>

        {/* Tier 3 Top 3 Weak Spots & Recasting Thresholds */}
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500"/>
              <h3 className="text-base font-bold text-slate-900">
                Top 3 Recurring Weak Spots (Tier 3 Memory)
              </h3>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              Recast &lt; 3x · Explain at 3+
            </span>
          </div>

          <div className="space-y-3">
            {profile.weakSpots.map((ws) => (<div key={ws.pattern} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-900">{ws.pattern}</span>
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${ws.occurrences >= 3
                ? 'bg-rose-100 text-rose-800'
                : 'bg-amber-100 text-amber-800'}`}>
                    {ws.occurrences} occurrence{ws.occurrences === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="mt-1 text-slate-600">{ws.description}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-rose-50/70 px-3 py-1.5 text-rose-900">
                    <span className="font-semibold">Slip:</span> {ws.lastExample}
                  </div>
                  <div className="rounded-xl bg-emerald-50/80 px-3 py-1.5 text-emerald-900">
                    <span className="font-semibold">Recast:</span> {ws.correction}
                  </div>
                </div>
              </div>))}
          </div>
        </div>
      </div>

      {/* Tier 2 Structured Vocabulary Bank */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-emerald-600"/>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Tier 2 · Structured Vocabulary &amp; Error Bank
              </h3>
              <p className="text-xs text-slate-500">
                Populated automatically after every Tutor voice/vision turn and synced with SRS.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
            ['all', 'All'],
            ['voice_lookup', 'Voice Lookup'],
            ['vision_lookup', 'Vision'],
            ['conversation_new', 'Conversation'],
            ['pronunciation_mistake', 'Pronunciation'],
            ['curriculum', 'Curriculum'],
        ].map(([val, label]) => (<button key={val} type="button" onClick={() => setSourceFilter(val)} className={`rounded-full px-3 py-1 font-semibold transition ${sourceFilter === val
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {label}
              </button>))}
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {vocab.map((item) => (<div key={item.id} className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 p-4 text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{item.wordOrPhrase}</span>
                  {item.ipa && <span className="font-mono text-slate-400">/{item.ipa}/</span>}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {item.sourceType}
                  </span>
                </div>
                <p className="font-semibold text-indigo-800">{item.nativeTranslation}</p>
                <p className="italic text-slate-500">&ldquo;{item.contextSentence}&rdquo;</p>
                <div className="pt-1">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round(item.masteryScore * 100)}%` }}/>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {Math.round(item.masteryScore * 100)}% mastery
                    </span>
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => void speakPhrase(item.wordOrPhrase, { lang: langMeta.bcp47 })} className="rounded-full bg-slate-50 p-2 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100" title="Listen">
                <Volume2 className="h-4 w-4"/>
              </button>
            </div>))}
        </div>
      </div>
    </div>);
}
