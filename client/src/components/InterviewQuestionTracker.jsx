import { useEffect, useMemo, useState } from 'react';
import { BriefcaseBusiness, Check, Circle, Plus, Search, Sparkles } from 'lucide-react';

const STORAGE_KEY = 'mumblebee-interview-questions-v1';

const STARTER_QUESTIONS = [
  ['Introduction', 'Tell me about yourself.'],
  ['Introduction', 'Walk me through your resume.'],
  ['Introduction', 'How would your colleagues describe you?'],
  ['Introduction', 'What should I know about you that is not on your resume?'],
  ['Motivation', 'Why are you interested in this role?'],
  ['Motivation', 'Why do you want to work for this company?'],
  ['Motivation', 'What do you know about our company and products?'],
  ['Motivation', 'Why are you leaving your current role?'],
  ['Motivation', 'What are you looking for in your next position?'],
  ['Motivation', 'What motivates you at work?'],
  ['Strengths & growth', 'What are your greatest strengths?'],
  ['Strengths & growth', 'What is an area you are working to improve?'],
  ['Strengths & growth', 'Tell me about a mistake you made and what you learned.'],
  ['Strengths & growth', 'How do you respond to feedback?'],
  ['Strengths & growth', 'What is a professional achievement you are proud of?'],
  ['Behavioral', 'Tell me about a time you handled a difficult challenge.'],
  ['Behavioral', 'Tell me about a time you had a disagreement with a coworker.'],
  ['Behavioral', 'Describe a time you took initiative.'],
  ['Behavioral', 'Tell me about a time you failed to meet a goal.'],
  ['Behavioral', 'Describe a time you had to adapt to a major change.'],
  ['Behavioral', 'Tell me about a time you received critical feedback.'],
  ['Behavioral', 'Give an example of how you worked effectively on a team.'],
  ['Behavioral', 'Tell me about a time you persuaded someone.'],
  ['Behavioral', 'Describe a time you had to make a decision with limited information.'],
  ['Behavioral', 'Tell me about a time you went above and beyond.'],
  ['Work style', 'How do you prioritize when you have competing deadlines?'],
  ['Work style', 'How do you stay organized?'],
  ['Work style', 'How do you handle stress or pressure?'],
  ['Work style', 'What kind of work environment helps you do your best?'],
  ['Work style', 'Do you prefer working independently or with a team?'],
  ['Role fit', 'What makes you a strong fit for this role?'],
  ['Role fit', 'Which skills would you bring to this team?'],
  ['Role fit', 'What would you focus on in your first 90 days?'],
  ['Role fit', 'What do you hope to learn in this position?'],
  ['Role fit', 'What would success look like for you in this role?'],
  ['Career goals', 'Where do you see yourself in five years?'],
  ['Career goals', 'What are your long-term career goals?'],
  ['Career goals', 'What skills are you currently developing?'],
  ['Practical', 'What are your salary expectations?'],
  ['Practical', 'When could you start?'],
  ['Practical', 'Are you interviewing with other companies?'],
  ['Wrap-up', 'Why should we hire you?'],
  ['Wrap-up', 'Is there anything else you would like us to know?'],
  ['Wrap-up', 'What questions do you have for us?'],
];

const INITIAL_QUESTIONS = STARTER_QUESTIONS.map(([category, question], index) => ({
  id: `starter-${index}`,
  category,
  question,
  status: 'Not started',
  notes: '',
}));

const STATUSES = ['Not started', 'Practiced', 'Confident'];

export function InterviewQuestionTracker() {
  const [questions, setQuestions] = useState(INITIAL_QUESTIONS);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All topics');
  const [status, setStatus] = useState('All progress');
  const [draft, setDraft] = useState('');
  const [draftCategory, setDraftCategory] = useState('My questions');

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) setQuestions(parsed);
      }
    } catch {
      // Keep the starter questions available if browser storage is blocked or invalid.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(questions));
    } catch {
      // The tracker remains usable for this session if storage is unavailable.
    }
  }, [questions]);

  const categories = useMemo(() => ['All topics', ...new Set(questions.map((item) => item.category))], [questions]);
  const filteredQuestions = useMemo(() => questions.filter((item) => {
    const matchesSearch = `${item.question} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesSearch && (category === 'All topics' || item.category === category)
      && (status === 'All progress' || item.status === status);
  }), [category, questions, search, status]);
  const practicedCount = questions.filter((item) => item.status !== 'Not started').length;
  const confidentCount = questions.filter((item) => item.status === 'Confident').length;

  const updateQuestion = (id, updates) => setQuestions((current) => current.map((item) => (
    item.id === id ? { ...item, ...updates } : item
  )));

  const addQuestion = (event) => {
    event.preventDefault();
    const question = draft.trim();
    if (!question) return;
    setQuestions((current) => [{
      id: `custom-${Date.now()}`,
      category: draftCategory.trim() || 'My questions',
      question,
      status: 'Not started',
      notes: '',
    }, ...current]);
    setDraft('');
  };

  return (
    <section className="rounded-[2rem] border border-orange-100 bg-white p-5 shadow-sm sm:p-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800"><BriefcaseBusiness className="h-4 w-4" /> Interview practice</p>
          <h1 className="mt-2 text-2xl font-black">Your interview question tracker</h1>
          <p className="mt-2 max-w-2xl text-sm text-stone-600">Save questions, practice your answers, and mark the ones you feel ready to answer. Your progress stays in this browser.</p>
        </div>
        <div className="grid min-w-52 grid-cols-2 gap-2 rounded-2xl bg-[#fffaf0] p-3 text-center">
          <div><p className="text-xl font-black text-amber-900">{practicedCount}<span className="text-sm font-semibold text-stone-400">/{questions.length}</span></p><p className="text-[11px] font-semibold text-stone-500">practiced</p></div>
          <div><p className="text-xl font-black text-emerald-700">{confidentCount}</p><p className="text-[11px] font-semibold text-stone-500">confident</p></div>
        </div>
      </div>

      <form onSubmit={addQuestion} className="mt-6 grid gap-2 rounded-2xl border border-orange-100 bg-[#fffdf8] p-3 sm:grid-cols-[1fr_10rem_auto]">
        <label className="sr-only" htmlFor="new-interview-question">Add an interview question</label>
        <input id="new-interview-question" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Add a question you want to practice…" className="min-w-0 rounded-xl border border-orange-100 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-400" />
        <label className="sr-only" htmlFor="new-interview-category">Question topic</label>
        <input id="new-interview-category" value={draftCategory} onChange={(event) => setDraftCategory(event.target.value)} placeholder="Topic" className="rounded-xl border border-orange-100 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-400" />
        <button type="submit" disabled={!draft.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-amber-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-4 w-4" /> Add question</button>
      </form>

      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <span className="sr-only">Search questions</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search questions or topics" className="w-full rounded-xl border border-orange-100 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-400" />
        </label>
        <select aria-label="Filter by topic" value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-xl border border-orange-100 bg-white px-3 py-2.5 text-sm text-stone-700 outline-none focus:border-amber-400">{categories.map((item) => <option key={item}>{item}</option>)}</select>
        <select aria-label="Filter by progress" value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-xl border border-orange-100 bg-white px-3 py-2.5 text-sm text-stone-700 outline-none focus:border-amber-400"><option>All progress</option>{STATUSES.map((item) => <option key={item}>{item}</option>)}</select>
      </div>

      <div className="mt-5 space-y-3">
        {filteredQuestions.map((item) => (
          <article key={item.id} className="rounded-2xl border border-orange-100 bg-white p-4 transition hover:border-amber-200">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex gap-3">
                <span className={`mt-0.5 rounded-full p-1.5 ${item.status === 'Confident' ? 'bg-emerald-100 text-emerald-700' : item.status === 'Practiced' ? 'bg-amber-100 text-amber-800' : 'bg-stone-100 text-stone-400'}`}>
                  {item.status === 'Confident' ? <Check className="h-4 w-4" /> : item.status === 'Practiced' ? <Sparkles className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                </span>
                <div><span className="rounded-full bg-orange-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-orange-800">{item.category}</span><h2 className="mt-2 font-bold leading-snug text-stone-900">{item.question}</h2></div>
              </div>
              <label className="sr-only" htmlFor={`status-${item.id}`}>Practice status for {item.question}</label>
              <select id={`status-${item.id}`} value={item.status} onChange={(event) => updateQuestion(item.id, { status: event.target.value })} className="self-start rounded-xl border border-orange-100 bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-stone-700 outline-none focus:border-amber-400">
                {STATUSES.map((option) => <option key={option}>{option}</option>)}
              </select>
            </div>
            <label className="mt-3 block"><span className="sr-only">Answer notes for: {item.question}</span><textarea value={item.notes} onChange={(event) => updateQuestion(item.id, { notes: event.target.value })} rows={item.notes ? 2 : 1} placeholder="Jot down a story, example, or key point for your answer…" className="w-full resize-y rounded-xl border border-transparent bg-[#fffaf0] px-3 py-2 text-xs text-stone-700 outline-none placeholder:text-stone-400 focus:border-amber-300" /></label>
          </article>
        ))}
        {filteredQuestions.length === 0 && <p className="rounded-2xl border border-dashed border-orange-200 bg-[#fffaf0] px-4 py-8 text-center text-sm text-stone-500">No questions match these filters. Add one above or change your search.</p>}
      </div>
    </section>
  );
}
