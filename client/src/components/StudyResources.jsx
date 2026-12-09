import React, { useCallback, useEffect, useState } from 'react';
import { Clapperboard, Coffee, Download, LoaderCircle, MapPin, Music2, Sparkles, Utensils } from 'lucide-react';
import { api } from '@/lib/api';

function getScenarioIcon(scenario) {
  const text = `${scenario.title} ${scenario.illustration}`.toLowerCase();
  if (/cafe|coffee|café|barista/.test(text)) return Coffee;
  if (/music|song|stage|concert|performance/.test(text)) return Music2;
  if (/film|movie|cinema|drama|interview/.test(text)) return Clapperboard;
  if (/travel|station|street|map|direction/.test(text)) return MapPin;
  if (/food|restaurant|market|meal/.test(text)) return Utensils;
  return Sparkles;
}

export function StudyResources({ curriculumId }) {
  const [workbooks, setWorkbooks] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const selected = workbooks.find((workbook) => workbook.id === selectedId);
  const content = selected?.workbookContent || {};

  const refresh = useCallback(async () => {
    setError('');
    try {
      const items = await api.getWorkbooks();
      setWorkbooks(items);
      setSelectedId((previous) => items.some((item) => item.id === previous) ? previous : items[0]?.id || '');
    } catch (err) {
      setError(err.message || 'Could not load study resources.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const generate = async () => {
    setGenerating(true);
    setError('');
    try {
      const workbook = await api.generateWorkbook(curriculumId);
      await refresh();
      setSelectedId(workbook.id);
    } catch (err) {
      setError(err.message || 'Could not generate the workbook.');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return <div className="flex items-center gap-2 p-6 text-sm text-stone-600"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading study resources…</div>;
  }

  return (
    <div className="space-y-5">
      <section className="print:hidden rounded-3xl border border-orange-100 bg-[#fffaf0] p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Personalized study workbook</p>
        <h2 className="mt-1 text-xl font-black">A printable review built from your learning</h2>
        <p className="mt-2 text-sm text-stone-600">Includes saved vocabulary and pronunciation, tailored grammar practice, illustrated-style dialogues, exercises, and spaced revision.</p>
        <button type="button" disabled={generating} onClick={() => void generate()} className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2.5 text-sm font-bold text-amber-950 disabled:opacity-50">
          {generating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {generating ? 'Creating workbook…' : 'Generate workbook'}
        </button>
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      </section>

      {workbooks.length > 0 && (
        <div className="print:hidden flex flex-wrap items-center gap-3">
          <label className="min-w-[220px] flex-1 text-sm font-semibold text-stone-700">
            Saved workbooks
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} className="mt-1 w-full rounded-xl border border-orange-200 bg-white px-3 py-2">
              {workbooks.map((workbook) => <option key={workbook.id} value={workbook.id}>{workbook.title} · {new Date(workbook.createdAt).toLocaleDateString()}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-900"><Download className="h-4 w-4" /> Print / Save as PDF</button>
        </div>
      )}

      {selected ? (
        <article className="study-workbook mx-auto max-w-3xl space-y-8 rounded-3xl border border-orange-100 bg-white p-6 shadow-sm sm:p-10">
          <header className="border-b-2 border-amber-300 pb-5">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-800">MumbleBee · Personalized workbook</p>
            <h1 className="mt-2 text-3xl font-black">{selected.title}</h1>
            <p className="mt-2 text-sm text-stone-500">Created {new Date(selected.createdAt).toLocaleDateString()}</p>
          </header>

          <section>
            <h2 className="mb-3 text-xl font-black">Vocabulary &amp; pronunciation</h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead><tr className="bg-amber-50"><th className="p-2">Word</th><th className="p-2">Reading</th><th className="p-2">Romanization</th><th className="p-2">Pronunciation guide</th><th className="p-2">IPA</th><th className="p-2">Meaning and example</th></tr></thead>
                <tbody>{(content.vocabulary || []).map((item, index) => <tr key={`${item.word}-${index}`} className="border-b border-orange-100"><td className="p-2 font-semibold">{item.word}</td><td className="p-2">{item.reading || '—'}</td><td className="p-2">{item.romanization || '—'}</td><td className="p-2">{item.pronunciationGuide || '—'}{item.phoneticNotes && <span className="mt-1 block text-xs text-stone-500">{item.phoneticNotes}</span>}</td><td className="p-2">{item.ipa || '—'}</td><td className="p-2">{item.meaning}{item.exampleTarget && <span className="mt-1 block font-medium">{item.exampleTarget}</span>}{item.exampleEnglish && <span className="mt-1 block text-stone-500">{item.exampleEnglish}</span>}</td></tr>)}</tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-xl font-black">Illustrated dialogues</h2>
            <div className="space-y-3">
              {(content.scenarios || []).map((scenario, index) => (
                <div key={`${scenario.title}-${index}`} className="rounded-2xl border border-orange-100 bg-[#fffaf0] p-4">
                  <div className="flex items-center gap-3">
                    {React.createElement(getScenarioIcon(scenario), { className: 'h-8 w-8 shrink-0 rounded-xl bg-amber-100 p-1.5 text-amber-800' })}
                    <h3 className="font-bold">{scenario.title}</h3>
                  </div>
                  <p className="mt-1 text-sm text-amber-800">Scene idea: {scenario.illustration}</p>
                  <div className="mt-3 space-y-2">{(scenario.dialogue || []).map((line, lineIndex) => <p key={lineIndex} className="rounded-xl bg-white p-3 text-sm"><strong>{line.speaker}:</strong> {line.target}<span className="mt-1 block text-stone-500">{line.translation}</span></p>)}</div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-xl font-black">Grammar clinic</h2>
            <div className="grid gap-3 sm:grid-cols-2">{(content.grammarClinics || []).map((item, index) => <div key={`${item.pattern}-${index}`} className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4"><h3 className="font-bold">{item.pattern}</h3><p className="mt-2 text-sm">{item.explanation}</p><p className="mt-2 text-sm"><strong>Example:</strong> {item.example}</p><p className="mt-2 text-xs text-stone-600"><strong>Your correction:</strong> {item.learnerCorrection}</p></div>)}</div>
          </section>

          <section>
            <h2 className="mb-3 text-xl font-black">Practice</h2>
            <ol className="list-decimal space-y-3 pl-5">{(content.exercises || []).map((item, index) => <li key={index} className="pb-2"><p>{item.prompt}</p><details className="mt-1 text-sm text-stone-600"><summary className="cursor-pointer font-semibold">Answer key</summary><p className="mt-1">{item.answer}</p></details></li>)}</ol>
          </section>

          <section>
            <h2 className="mb-3 text-xl font-black">Spaced revision</h2>
            <div className="grid gap-2 sm:grid-cols-2">{(content.revisionWords || []).map((item, index) => <div key={`${item.word}-${index}`} className="rounded-xl border border-orange-100 p-3"><p className="font-semibold">{item.word} <span className="text-xs font-normal text-amber-800">· {item.status}</span></p><p className="text-sm text-stone-600">{item.meaning}</p></div>)}</div>
          </section>
        </article>
      ) : (
        <div className="rounded-3xl border border-dashed border-orange-200 bg-white p-8 text-center text-sm text-stone-600">Generate a workbook to create a printable study resource from your current vocabulary, curriculum, and learning notes.</div>
      )}
    </div>
  );
}
