import React, { useEffect, useState } from 'react';
import { BookOpenCheck, MessageCircle, Settings2, Sparkles } from 'lucide-react';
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
    setIsOpen,
    setActiveTab,
    sendTextPrompt,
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

  return (
    <div className="min-h-screen bg-[#fff9ed] text-stone-900">
      <header className="sticky top-0 z-30 border-b border-amber-100 bg-[#fffaf0]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="/" className="text-xl font-black tracking-tight">MumbleBee <span className="text-amber-600">Tutor</span></a>
          <nav aria-label="Tutor workspace" className="flex flex-wrap gap-1 rounded-2xl bg-orange-100/70 p-1 text-xs font-semibold">
            {PANELS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-current={panel === id ? 'page' : undefined} onClick={() => setPanel(id)} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 transition ${panel === id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </nav>
          <button type="button" onClick={() => setSettingsOpen(true)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-white hover:text-stone-900">
            <Settings2 className="h-4 w-4" /> Settings
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {panel === 'conversation' && (
          <section aria-label="Tutor conversation">
            <p className="mb-3 text-sm text-stone-600">A focused space for voice, text, transcript lookups, and pronunciation practice. Your learning state stays shared across modes.</p>
            <TutorWidget embedded />
          </section>
        )}
        {panel === 'curriculum' && (
          <CurriculumTracker language={profile.targetLanguage} onResume={resumeLesson} />
        )}
        {panel === 'resources' && <StudyResources />}
        {panel === 'history' && <ConversationHistory />}
      </main>
    </div>
  );
}
