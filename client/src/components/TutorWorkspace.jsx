import React, { useEffect, useState } from 'react';
import { BookMarked, BookOpenCheck, MessageCircle, Settings2, Sparkles } from 'lucide-react';
import { ConversationHistory } from '@/components/ConversationHistory';
import { CurriculumTracker } from '@/components/CurriculumTracker';
import { StudyResources } from '@/components/StudyResources';
import { TutorWidget } from '@/components/TutorWidget';
import { useTutor } from '@/components/TutorProvider';
import { OnboardingFlow } from '@/components/OnboardingFlow';

const PANELS = [
  { id: 'conversation', label: 'Tutor', icon: MessageCircle },
  { id: 'curriculum', label: 'Curriculum', icon: Sparkles },
  { id: 'resources', label: 'Study resources', icon: BookOpenCheck },
  { id: 'history', label: 'Past conversations', icon: MessageCircle },
];

export function TutorWorkspace({ profile, onProfileChange }) {
  const [panel, setPanel] = useState('conversation');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const {
    isConnected,
    setIsOpen,
    setActiveTab,
    sendTextPrompt,
    sessionWords,
    setShowSessionSummary,
  } = useTutor();

  useEffect(() => {
    setIsOpen(true);
    setActiveTab('voice');
    const prompt = sessionStorage.getItem('mumblebee.tutor.initialPrompt');
    if (prompt) {
      sessionStorage.removeItem('mumblebee.tutor.initialPrompt');
      window.setTimeout(() => void sendTextPrompt(prompt), 0);
    }
  }, [sendTextPrompt, setActiveTab, setIsOpen]);

  const resumeLesson = (curriculum, lesson) => {
    setPanel('conversation');
    setActiveTab('voice');
    setIsOpen(true);
    void sendTextPrompt(`Continue my lesson "${lesson.title}" in my ${curriculum.title} curriculum. Its learning objectives are: ${(lesson.learningObjectives || []).join('; ')}. Stay focused on "${curriculum.interest}".`);
  };

  if (settingsOpen) {
    return (
      <OnboardingFlow
        profile={profile}
        onComplete={(updatedProfile) => {
          setSettingsOpen(false);
          onProfileChange(updatedProfile);
        }}
      />
    );
  }

  const isConversation = panel === 'conversation';

  return (
    <div className={`${isConversation ? 'flex h-[100dvh] flex-col overflow-hidden' : 'min-h-screen'} bg-[#FAF6EE] text-[#1F1C18]`}>
      <header className="z-30 shrink-0 border-b border-stone-900/[0.08] bg-[#FFFDF8]">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
          <a href="/" className="flex min-w-0 items-center gap-2 text-base font-black tracking-tight sm:text-lg" aria-label={`MumbleBee ${profile.tutorName || 'Tutor'}`}>
            <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm">
              🐝
              {isConnected && <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[#FFFDF8]" />}
            </span>
            <span className="truncate">{profile.tutorName || 'Tutor'}</span>
          </a>
          <div className="hidden min-w-0 items-center gap-2 lg:flex">
            <span className="max-w-48 truncate rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">{profile.targetLanguage}</span>
            {profile.focusTrack && <span className="max-w-56 truncate text-xs text-stone-500">{profile.focusTrack}</span>}
          </div>
          <nav aria-label="Tutor workspace" className="hidden items-center gap-0.5 rounded-xl bg-stone-100/80 p-1 md:flex">
            {PANELS.map(({ id, label }) => (
              <button key={id} type="button" aria-current={panel === id ? 'page' : undefined} onClick={() => setPanel(id)} className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${panel === id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-900'}`}>
                {label}
              </button>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => setShowSessionSummary(true)} className="inline-flex h-9 items-center gap-1 rounded-full bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 sm:px-3" aria-label={`${sessionWords.length} session vocabulary words`}>
              <BookMarked className="h-3.5 w-3.5" /><span>{sessionWords.length}</span>
            </button>
            <label className="sr-only" htmlFor="tutor-workspace-panel">Workspace section</label>
            <select
              id="tutor-workspace-panel"
              value={panel}
              onChange={(event) => setPanel(event.target.value)}
              className="max-w-36 rounded-lg border border-stone-900/10 bg-white px-2 py-2 text-xs font-semibold text-stone-700 outline-none md:hidden"
            >
              {PANELS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
            <button type="button" onClick={() => setSettingsOpen(true)} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-stone-600 hover:bg-amber-50 hover:text-stone-900 sm:w-auto sm:gap-1.5 sm:px-3" aria-label="Settings" title="Settings">
              <Settings2 className="h-4 w-4" /><span className="hidden text-sm font-semibold sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>

      <main className={isConversation ? 'flex min-h-0 flex-1 flex-col' : 'mx-auto w-full max-w-7xl px-4 py-6 sm:px-6'}>
        {panel === 'conversation' && (
          <section aria-label="Tutor conversation" className="flex min-h-0 flex-1 flex-col lg:p-4">
            <TutorWidget embedded />
          </section>
        )}
        {panel === 'curriculum' && (
          <CurriculumTracker language={profile.targetLanguage} onResume={resumeLesson} />
        )}
        {panel === 'resources' && <StudyResources language={profile.targetLanguage} />}
        {panel === 'history' && <ConversationHistory />}
      </main>
    </div>
  );
}
