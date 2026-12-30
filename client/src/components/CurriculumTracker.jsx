import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Check, FileDown, LoaderCircle, Plus, SkipForward, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';

const INTEREST_SUGGESTIONS = {
  Korean: ['K-Pop', 'K-Dramas', 'Variety Shows'],
  Japanese: ['Anime', 'Manga', 'J-Pop', 'Gaming'],
  Mandarin: ['C-Dramas', 'Xianxia / Historical', 'Mandopop'],
  Thai: ['BL Dramas', 'GL Dramas', 'T-Pop', 'Thai Food'],
  Spanish: ['Latin Music', 'Spanish Series', 'Travel'],
  French: ['French Cinema', 'Chanson / Rap', 'Café and Fashion'],
};

function ProgressBar({ label, value }) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-semibold text-stone-600">
        <span>{label}</span>
        <span>{percent}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-orange-100">
        <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function CurriculumTracker({ language, onResume }) {
  const [curriculums, setCurriculums] = useState([]);
  const [knownWords, setKnownWords] = useState([]);
  const [grammarProgress, setGrammarProgress] = useState([]);
  const [masterGuide, setMasterGuide] = useState(null);
  const [interest, setInterest] = useState('');
  const [tangent, setTangent] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [items, vocabulary, grammar, guideList] = await Promise.all([
        api.getCurriculums(language),
        api.getVocabulary({ status: 'known', lang: language }),
        api.getGrammarProgress(language),
        api.getStudyGuides({ lang: language, kind: 'master' }).catch(() => ({ guides: [] })),
      ]);
      setCurriculums(items);
      setKnownWords(vocabulary);
      setGrammarProgress(grammar);
      setMasterGuide(guideList?.guides?.[0] || null);
      setSelectedId((previous) => items.some((item) => item.id === previous)
        ? previous
        : (items.find((item) => item.status === 'active' && !item.isBonus)?.id || items[0]?.id || ''));
    } catch (err) {
      setError(err.message || 'Could not load curriculum progress.');
    } finally {
      setLoading(false);
    }
  }, [language]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selected = curriculums.find((item) => item.id === selectedId);
  const vocabularyTargets = useMemo(() => selected?.lessons.flatMap((lesson) => lesson.vocabulary || []) || [], [selected]);
  const knownSet = useMemo(() => new Set(knownWords.map((item) => (item.wordOrPhrase || '').toLocaleLowerCase())), [knownWords]);
  const learnedCount = vocabularyTargets.filter((item) => knownSet.has((item.word || item.wordOrPhrase || '').toLocaleLowerCase())).length;
  const grammarTargets = selected?.lessons.flatMap((lesson) => lesson.grammarTargets || []) || [];
  const grammarScores = grammarTargets.map((target) => grammarProgress.find((item) =>
    item.grammarPattern.toLocaleLowerCase() === target.toLocaleLowerCase()
  )?.masteryScore ?? 0);
  const grammarMastery = grammarScores.length ? grammarScores.reduce((sum, score) => sum + score, 0) / grammarScores.length : 0;
  const completedLessons = selected?.lessons.filter((lesson) => lesson.status === 'completed').length || 0;

  const createCurriculum = async (isBonus = false) => {
    if (!interest.trim()) return;
    setSaving(true);
    setError('');
    try {
      const created = await api.generateCurriculum(interest.trim(), isBonus);
      setInterest('');
      await refresh();
      if (created?.id) setSelectedId(created.id);
    } catch (err) {
      setError(err.message || 'Could not create this curriculum.');
    } finally {
      setSaving(false);
    }
  };

  const updateLesson = async (lesson, status) => {
    if (!selected) return;
    setSaving(true);
    setError('');
    try {
      await api.updateCurriculumLesson(selected.id, lesson.id, { status, completionScore: status === 'completed' ? 100 : undefined });
      await refresh();
    } catch (err) {
      setError(err.message || 'Could not update lesson progress.');
    } finally {
      setSaving(false);
    }
  };

  const addTangent = async () => {
    if (!selected || !tangent.trim()) return;
    setSaving(true);
    setError('');
    try {
      const bonus = await api.appendCurriculumLesson(selected.id, tangent.trim());
      setTangent('');
      await refresh();
      if (bonus?.id) setSelectedId(bonus.id);
    } catch (err) {
      setError(err.message || 'Could not add this side topic.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex items-center gap-2 p-6 text-sm text-stone-600"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading curriculum…</div>;
  }

  return (
    <section className="space-y-5">
      <form onSubmit={(event) => { event.preventDefault(); void createCurriculum(); }} className="rounded-3xl border border-orange-100 bg-[#fffaf0] p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Adaptive interest curriculum</p>
        <h2 className="mt-1 text-xl font-black">Learn through something you love</h2>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input value={interest} onChange={(event) => setInterest(event.target.value)} placeholder="e.g. BTS interviews, anime, French cinema" className="min-w-0 flex-1 rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-400" />
          <button type="submit" disabled={saving || !interest.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-amber-950 disabled:opacity-50">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Create my path
          </button>
        </div>
        {!!INTEREST_SUGGESTIONS[language]?.length && (
          <div className="mt-3 flex flex-wrap gap-2">
            {INTEREST_SUGGESTIONS[language].map((suggestion) => (
              <button key={suggestion} type="button" onClick={() => setInterest(suggestion)} className="rounded-full border border-orange-200 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-50">
                {suggestion}
              </button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      </form>

      {curriculums.length > 1 && (
        <label className="block text-sm font-semibold text-stone-700">
          Curriculum
          <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} className="mt-1 w-full rounded-xl border border-orange-200 bg-white px-3 py-2">
            {curriculums.map((item) => <option key={item.id} value={item.id}>{item.title}{item.isStarter ? ' · starter' : ''}{item.isBonus ? ' · bonus' : ''}</option>)}
          </select>
        </label>
      )}

      {selected ? (
        <div className="rounded-3xl border border-orange-100 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-800">{selected.interest}{selected.isStarter ? ' · starter path' : ''}</p>
              <h2 className="mt-1 text-2xl font-black">{selected.title}</h2>
              <p className="mt-1 text-sm text-stone-600">{selected.cefrLevel} · {selected.status}{selected.topicLocked ? ' · topic-locked' : ''}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {masterGuide && (
                <a
                  href={api.getStudyGuidePdfUrl(masterGuide.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-900 hover:bg-indigo-100"
                >
                  <BookOpen className="h-4 w-4" /> Complete {language} Guide (PDF)
                </a>
              )}
              {selected.lessons.some((lesson) => lesson.status === 'ongoing') && (
                <button type="button" onClick={() => onResume?.(selected, selected.lessons.find((lesson) => lesson.status === 'ongoing'))} className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-amber-950">
                  Resume where you left off <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <ProgressBar label="Vocabulary learned" value={vocabularyTargets.length ? learnedCount / vocabularyTargets.length : 0} />
            <ProgressBar label="Grammar understood" value={grammarMastery} />
            <ProgressBar label="Conversation milestones" value={selected.lessons.length ? completedLessons / selected.lessons.length : 0} />
          </div>
          <ol className="mt-6 space-y-3">
            {selected.lessons.map((lesson) => (
              <li key={lesson.id} className="rounded-2xl border border-orange-100 bg-[#fffaf0] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1 text-xs font-bold uppercase text-amber-800">
                      {lesson.status === 'completed' && <Check className="h-3.5 w-3.5" aria-label="Completed" />}
                      {lesson.cefrLevel ? `${lesson.cefrLevel} · ${lesson.status}` : lesson.status}
                      {lesson.isBonus && ' · bonus'}
                    </p>
                    <h3 className="mt-1 font-bold">{lesson.sequenceNumber}. {lesson.title}</h3>
                    <p className="mt-1 text-sm text-stone-600">{lesson.description}</p>
                    {!!lesson.learningObjectives?.length && <p className="mt-2 text-xs text-stone-500">Goal: {lesson.learningObjectives.join(' · ')}</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <a
                      href={api.getCurriculumLessonPdfUrl(selected.id, lesson.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50"
                    >
                      <FileDown className="h-3.5 w-3.5" /> PDF
                    </a>
                    <a
                      href={api.getCurriculumLessonGuideUrl(selected.id, lesson.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      <BookOpen className="h-3.5 w-3.5" /> Bonus Guide
                    </a>
                    {lesson.status !== 'completed' && lesson.status !== 'skipped' && (
                      <>
                        <button type="button" disabled={saving} onClick={() => void updateLesson(lesson, 'skipped')} className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600"><SkipForward className="h-3.5 w-3.5" /> Skip topic (already know)</button>
                        <button type="button" disabled={saving} onClick={() => void updateLesson(lesson, 'completed')} className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-800"><Check className="h-3.5 w-3.5" /> Complete</button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <input value={tangent} onChange={(event) => setTangent(event.target.value)} placeholder="Add a related side topic" className="min-w-0 flex-1 rounded-xl border border-orange-200 px-3 py-2 text-sm" />
            <button type="button" disabled={saving || !tangent.trim()} onClick={() => void addTangent()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-900 disabled:opacity-50"><Plus className="h-4 w-4" /> Add bonus lesson</button>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-orange-200 bg-white p-8 text-center text-sm text-stone-600">Create an interest-based path to see your upcoming lessons and progress here.</div>
      )}
    </section>
  );
}
