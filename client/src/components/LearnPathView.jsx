import React, { useEffect, useState } from 'react';
import { Award, BookOpen, CheckCircle2, Clock, Download, FileDown, Gauge, Globe2, Mic, Sparkles, Trash2, Volume2, } from 'lucide-react';
import { api } from '@/lib/api';
import { speakPhrase } from '@/lib/audioEngine';
import { getClientLanguageMeta } from '@/lib/languages';
import { cacheLessonOffline, getOfflineLessons, removeOfflineLesson } from '@/lib/offlineDb';
import { useTutor } from './TutorProvider';
const CEFR_BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export function LearnPathView({ currentLevel, onLevelUpdated, }) {
    const { setActiveLessonId, setScreenContext, openShadowCoach, bumpMemoryVersion, targetLanguage } = useTutor();
    const langMeta = getClientLanguageMeta(targetLanguage);
    const [lessons, setLessons] = useState([]);
    const [selectedLesson, setSelectedLesson] = useState(null);
    const [offlineIds, setOfflineIds] = useState(new Set());
    const [loading, setLoading] = useState(true);
    const [slowMode, setSlowMode] = useState(false);
    // Exercise state inside Lesson Player
    const [builderTokens, setBuilderTokens] = useState({});
    const [textAnswers, setTextAnswers] = useState({});
    const [choiceAnswers, setChoiceAnswers] = useState({});
    const [checkedExercises, setCheckedExercises] = useState({});
    const [lessonSavedMsg, setLessonSavedMsg] = useState(null);
    // Placement test state
    const [showPlacement, setShowPlacement] = useState(false);
    const [placementQuestions, setPlacementQuestions] = useState([]);
    const [placementAnswers, setPlacementAnswers] = useState({});
    const [placementResult, setPlacementResult] = useState(null);
    const loadLessons = async (resetSelection = false) => {
        setLoading(true);
        try {
            const [data, cached] = await Promise.all([api.getLessons(), getOfflineLessons()]);
            setLessons(data);
            setOfflineIds(new Set(cached.map((c) => c.id)));
            if (resetSelection || !selectedLesson || !data.some((l) => l.id === selectedLesson.id)) {
                setSelectedLesson(data[0] || null);
            }
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => {
        setBuilderTokens({});
        setTextAnswers({});
        setChoiceAnswers({});
        setCheckedExercises({});
        void loadLessons(true);
    }, [targetLanguage]);
    useEffect(() => {
        if (selectedLesson) {
            setActiveLessonId(selectedLesson.id);
            setScreenContext(`Lesson ${selectedLesson.cefrLevel}: ${selectedLesson.title}`);
        }
    }, [selectedLesson, setActiveLessonId, setScreenContext]);
    const toggleOfflineDeck = async (lesson) => {
        if (offlineIds.has(lesson.id)) {
            await removeOfflineLesson(lesson.id);
            setOfflineIds((prev) => {
                const next = new Set(prev);
                next.delete(lesson.id);
                return next;
            });
        }
        else {
            await cacheLessonOffline(lesson);
            setOfflineIds((prev) => new Set(prev).add(lesson.id));
        }
    };
    const openPlacement = async () => {
        setShowPlacement(true);
        setPlacementResult(null);
        const res = await api.getPlacement();
        setPlacementQuestions(res.questions);
    };
    const submitPlacement = async () => {
        const res = await api.submitPlacement(placementAnswers);
        setPlacementResult(res);
        onLevelUpdated();
    };
    const handleCompleteLesson = async () => {
        if (!selectedLesson)
            return;
        const total = selectedLesson.exercises.length || 1;
        const correctCount = Object.values(checkedExercises).filter(Boolean).length;
        const score = Math.max(75, Math.round((correctCount / total) * 100));
        await api.completeLesson(selectedLesson.id, score);
        setLessonSavedMsg(`Completed (+${Math.round(score / 2)} XP) · Unit vocab synced to SRS`);
        bumpMemoryVersion();
        onLevelUpdated();
        await loadLessons();
        setTimeout(() => setLessonSavedMsg(null), 4000);
    };
    if (loading) {
        return (<div className="rounded-3xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading CEFR curriculum modules...
      </div>);
    }
    return (<div className="space-y-6">
      {/* CEFR Level Band & Placement Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
              CEFR Path · Active Level {currentLevel}
            </span>
            <span className="text-xs text-slate-500">5–12 min bite-sized modules</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {CEFR_BANDS.map((lvl) => (<span key={lvl} className={`rounded-xl px-3 py-1 text-xs font-semibold ${lvl === currentLevel
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-500'}`}>
                {lvl}
              </span>))}
          </div>
        </div>

        <button type="button" onClick={() => void openPlacement()} className="inline-flex items-center gap-2 rounded-2xl bg-orange-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-orange-700">
          <Sparkles className="h-4 w-4"/>
          Adaptive CEFR Placement Test
        </button>
      </div>

      {/* Placement Test Modal */}
      {showPlacement && (<div className="rounded-3xl border border-indigo-200 bg-white p-6 shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Adaptive CEFR Diagnostic (A1–C1)</h3>
              <p className="text-xs text-slate-500">
                Updates your Learner Profile and adapts {langMeta.tutorName}’s Tutor vocabulary.
              </p>
            </div>
            <button type="button" onClick={() => setShowPlacement(false)} className="rounded-xl px-3 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100">
              Close
            </button>
          </div>

          {placementResult ? (<div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-950">
              <p className="font-bold">
                Assigned CEFR Level: {placementResult.assignedLevel} ({placementResult.score}/
                {placementResult.total} correct)
              </p>
              <p className="mt-1 text-xs">
                Your learner profile and Tutor prompt are now tuned to{' '}
                {placementResult.assignedLevel}.
              </p>
            </div>) : (<div className="mt-4 space-y-4">
              {placementQuestions.map((q, idx) => (<div key={q.id} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                  <p className="text-xs font-bold text-indigo-700">
                    Q{idx + 1} · {q.level}
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-900">{q.prompt}</p>
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, optIdx) => {
                        const picked = placementAnswers[q.id] === optIdx;
                        return (<button key={opt} type="button" onClick={() => setPlacementAnswers((prev) => ({ ...prev, [q.id]: optIdx }))} className={`rounded-xl px-3 py-2 text-left text-xs font-medium ring-1 transition ${picked
                                ? 'bg-slate-900 text-white ring-slate-900'
                                : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-100'}`}>
                          {opt}
                        </button>);
                    })}
                  </div>
                </div>))}
              <button type="button" onClick={() => void submitPlacement()} className="rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700">
                Calibrate My CEFR Level
              </button>
            </div>)}
        </div>)}

      {/* Main Grid: Module Selector + Interactive Lesson Player */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          {lessons.map((lesson) => {
            const active = selectedLesson?.id === lesson.id;
            const completed = lesson.progress?.completed;
            const isOffline = offlineIds.has(lesson.id);
            return (<div key={lesson.id} onClick={() => setSelectedLesson(lesson)} className={`cursor-pointer rounded-3xl border p-4 transition ${active
                    ? 'border-slate-900 bg-white shadow-md'
                    : 'border-slate-200 bg-white/80 hover:border-slate-300'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                      {lesson.cefrLevel} · U{lesson.unitNumber}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Clock className="h-3 w-3"/> {lesson.durationMinutes}m
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {completed && <CheckCircle2 className="h-4 w-4 text-emerald-600"/>}
                    <a
                      href={api.getLessonPdfUrl(lesson.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title="Download lesson PDF"
                      aria-label={`Download PDF for ${lesson.title}`}
                      className="rounded-full bg-amber-50 p-1.5 text-amber-800 transition hover:bg-amber-100"
                    >
                      <FileDown className="h-3.5 w-3.5"/>
                    </a>
                    <button type="button" onClick={(e) => {
                    e.stopPropagation();
                    void toggleOfflineDeck(lesson);
                }} title={isOffline ? 'Remove offline deck' : 'Download offline deck (IndexedDB)'} className={`rounded-full p-1.5 text-xs transition ${isOffline
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-500 hover:text-slate-800'}`}>
                      {isOffline ? <Trash2 className="h-3.5 w-3.5"/> : <Download className="h-3.5 w-3.5"/>}
                    </button>
                  </div>
                </div>
                <h3 className="mt-2 text-sm font-bold text-slate-900">{lesson.title}</h3>
                <p className="mt-1 text-xs text-slate-500">{lesson.theme}</p>
              </div>);
        })}
        </div>

        {/* Selected Lesson Player */}
        {selectedLesson && (<div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-orange-600">
                  <BookOpen className="h-4 w-4"/>
                  <span>
                    Unit {selectedLesson.unitNumber} · {selectedLesson.cefrLevel} ·{' '}
                    {selectedLesson.theme}
                  </span>
                </div>
                <h2 className="mt-1 text-xl font-bold text-slate-900">{selectedLesson.title}</h2>
                <p className="mt-1 text-sm text-slate-600">{selectedLesson.description}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={api.getLessonPdfUrl(selectedLesson.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-950 ring-1 ring-amber-300 transition hover:bg-amber-200"
                >
                  <FileDown className="h-3.5 w-3.5"/>
                  Lesson PDF
                </a>
                <a
                  href={api.getLessonGuideUrl(selectedLesson.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200 transition hover:bg-indigo-100"
                >
                  <BookOpen className="h-3.5 w-3.5"/>
                  Bonus Guide
                </a>
                <button type="button" onClick={() => setSlowMode((s) => !s)} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${slowMode
                ? 'bg-amber-100 text-amber-900 ring-amber-300'
                : 'bg-slate-50 text-slate-700 ring-slate-200'}`}>
                  <Gauge className="h-3.5 w-3.5"/>
                  Audio: {slowMode ? '0.75x Slow' : '1.0x Normal'}
                </button>
              </div>
            </div>

            {/* Grammar & Cultural Notes */}
            <div className="grid gap-4 md:grid-cols-2">
              {selectedLesson.grammarNotes.map((g, i) => (<div key={i} className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-indigo-800">
                    {g.title}
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{g.explanation}</p>
                  <div className="mt-2.5 space-y-1.5">
                    {g.examples.map((ex, j) => (<div key={j} className="rounded-xl bg-white px-3 py-1.5 text-xs">
                        <p className="font-semibold text-slate-900">{ex.target}</p>
                        <p className="text-slate-500">{ex.native}</p>
                      </div>))}
                  </div>
                </div>))}
            </div>

            {selectedLesson.culturalNotes.map((c, i) => (<div key={i} className="flex items-start gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 text-xs">
                <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"/>
                <div>
                  <span className="font-bold text-amber-950">{c.title}: </span>
                  <span className="text-amber-900">{c.body}</span>
                </div>
              </div>))}

            {/* Native Dialogue Immersion */}
            <div>
              <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                Immersion Dialogue · Listen &amp; Shadow
              </h4>
              <div className="space-y-2.5">
                {selectedLesson.dialogue.map((line, i) => (<div key={i} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase text-indigo-700">
                        {line.speaker}
                      </span>
                      <p className="text-sm font-semibold text-slate-900">{line.text}</p>
                      <p className="text-xs text-slate-500">{line.translation}</p>
                      {line.ipa && (<p className="mt-0.5 font-mono text-[11px] text-slate-400">/{line.ipa}/</p>)}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button type="button" onClick={() => void speakPhrase(line.text, {
                    rate: slowMode ? 0.75 : 1.0,
                    lang: langMeta.bcp47,
                })} className="rounded-full bg-white p-2 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100" title="Listen">
                        <Volume2 className="h-4 w-4"/>
                      </button>
                      <button type="button" onClick={() => openShadowCoach(line.text)} className="rounded-full bg-indigo-50 p-2 text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100" title="Practice shadowing with Tutor">
                        <Mic className="h-4 w-4"/>
                      </button>
                    </div>
                  </div>))}
              </div>
            </div>

            {/* Interactive Active Recall Exercises */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Active Recall Drills
              </h4>
              {selectedLesson.exercises.map((ex) => {
                const passed = checkedExercises[ex.id];
                const built = builderTokens[ex.id] || [];
                const availableTokens = [
                    ...(ex.tokens || []),
                    ...(ex.distractors || []),
                ].sort();
                return (<div key={ex.id} className={`rounded-2xl border p-4 ${passed === true
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-slate-200 bg-white'}`}>
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        {ex.type.replace('_', ' ')}
                      </span>
                      {passed && (<span className="text-xs font-bold text-emerald-700">Correct!</span>)}
                    </div>
                    <p className="mt-2 text-sm font-semibold text-slate-900">{ex.prompt}</p>

                    {ex.type === 'sentence_builder' && (<div className="mt-3 space-y-2.5">
                        <div className="flex min-h-[42px] flex-wrap gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2">
                          {built.map((tok, idx) => (<button key={`${tok}-${idx}`} type="button" onClick={() => setBuilderTokens((prev) => ({
                                ...prev,
                                [ex.id]: built.filter((_, j) => j !== idx),
                            }))} className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white">
                              {tok}
                            </button>))}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {availableTokens.map((tok, idx) => (<button key={`${tok}-${idx}`} type="button" onClick={() => setBuilderTokens((prev) => ({
                                ...prev,
                                [ex.id]: [...built, tok],
                            }))} className="rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-800 ring-1 ring-slate-200 hover:bg-slate-100">
                              {tok}
                            </button>))}
                        </div>
                        <button type="button" onClick={() => {
                            const attempt = built.join(' ').trim().toLowerCase();
                            const ok = attempt === ex.targetText.trim().toLowerCase();
                            setCheckedExercises((prev) => ({ ...prev, [ex.id]: ok }));
                        }} className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">
                          Check Sentence
                        </button>
                      </div>)}

                    {ex.type === 'multiple_choice' && (<div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {(ex.tokens || []).map((opt) => {
                            const picked = choiceAnswers[ex.id] === opt;
                            return (<button key={opt} type="button" onClick={() => {
                                    setChoiceAnswers((prev) => ({ ...prev, [ex.id]: opt }));
                                    setCheckedExercises((prev) => ({
                                        ...prev,
                                        [ex.id]: opt === ex.targetText,
                                    }));
                                }} className={`rounded-xl px-3 py-2 text-left text-xs font-medium ring-1 ${picked
                                    ? opt === ex.targetText
                                        ? 'bg-emerald-600 text-white ring-emerald-600'
                                        : 'bg-rose-600 text-white ring-rose-600'
                                    : 'bg-slate-50 text-slate-800 ring-slate-200 hover:bg-slate-100'}`}>
                              {opt}
                            </button>);
                        })}
                      </div>)}

                    {ex.type === 'active_recall' && (<div className="mt-3 flex flex-wrap gap-2">
                        <input type="text" value={textAnswers[ex.id] || ''} onChange={(e) => setTextAnswers((prev) => ({ ...prev, [ex.id]: e.target.value }))} placeholder={ex.hint || 'Type in Spanish...'} className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"/>
                        <button type="button" onClick={() => {
                            const clean = (textAnswers[ex.id] || '').trim().toLowerCase();
                            const expected = ex.targetText.trim().toLowerCase();
                            const ok = clean === expected ||
                                clean.replace(/[¿¡.,!?]/g, '') === expected.replace(/[¿¡.,!?]/g, '');
                            setCheckedExercises((prev) => ({ ...prev, [ex.id]: ok }));
                        }} className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">
                          Verify
                        </button>
                      </div>)}

                    {ex.type === 'shadowing' && (<div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-900">
                          {ex.targetText}
                        </span>
                        <button type="button" onClick={() => void speakPhrase(ex.targetText, {
                            rate: slowMode ? 0.75 : 1.0,
                            lang: langMeta.bcp47,
                        })} className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-slate-200">
                          <Volume2 className="h-3.5 w-3.5"/> Play
                        </button>
                        <button type="button" onClick={() => {
                            openShadowCoach(ex.targetText);
                            setCheckedExercises((prev) => ({ ...prev, [ex.id]: true }));
                        }} className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white">
                          <Mic className="h-3.5 w-3.5"/> Shadow with {langMeta.tutorName}
                        </button>
                      </div>)}
                  </div>);
            })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              {lessonSavedMsg ? (<span className="text-xs font-semibold text-emerald-700">{lessonSavedMsg}</span>) : (<span className="text-xs text-slate-500">
                  Completing syncs {selectedLesson.vocabItems.length} unit phrases into your SRS queue.
                </span>)}
              <button type="button" onClick={() => void handleCompleteLesson()} className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700">
                <Award className="h-4 w-4"/>
                Complete Module &amp; Sync SRS
              </button>
            </div>
          </div>)}
      </div>
    </div>);
}
