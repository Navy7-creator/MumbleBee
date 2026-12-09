import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, BookOpenCheck, MessageCircle, Settings2, Wifi, WifiOff, Sparkles, Music2, Clapperboard, Volume2, ChartNoAxesCombined, BriefcaseBusiness } from 'lucide-react';
import { FlashcardDeck } from '@/components/FlashcardDeck';
import { LearnPathView } from '@/components/LearnPathView';
import { MemoryAnalyticsView } from '@/components/MemoryAnalyticsView';
import { SrsReviewView } from '@/components/SrsReviewView';
import { ConversationHistory } from '@/components/ConversationHistory';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { TutorWorkspace } from '@/components/TutorWorkspace';
import { useTutor } from '@/components/TutorProvider';
import { api } from '@/lib/api';
import { getClientLanguageMeta } from '@/lib/languages';
import { speakPhrase } from '@/lib/audioEngine';
import { InterviewQuestionTracker } from '@/components/InterviewQuestionTracker';

const WORKSPACE_TABS = [
  { id: 'chat', label: 'Live Voice Chat', icon: MessageCircle },
  { id: 'interests', label: 'Shows & Music', icon: Clapperboard },
  { id: 'basics', label: 'Build Your Basics', icon: BookOpen },
  { id: 'listening', label: 'Listening Room', icon: Volume2 },
  { id: 'flashcards', label: 'My Flashcards', icon: BookOpenCheck },
  { id: 'interview', label: 'Interview Prep', icon: BriefcaseBusiness },
  { id: 'progress', label: 'My Progress', icon: ChartNoAxesCombined },
];

const INTEREST_IDEAS = {
  Korean: ['BTS', 'BLACKPINK', 'SEVENTEEN', 'Stray Kids', 'TXT', 'ENHYPEN', 'K-dramas', 'Variety shows'],
  Japanese: ['Anime', 'Manga', 'J-pop', 'Japanese dramas', 'Gaming', 'Japanese culture'],
  Mandarin: ['C-dramas', 'Historical dramas', 'Xianxia', 'Romance', 'Chinese music', 'Chinese culture'],
  Thai: ['BL dramas', 'GL dramas', 'Thai series', 'Thai music', 'Thai food', 'Thai culture'],
  Spanish: ['Spanish-language series', 'Latin music', 'Movies', 'Travel', 'Food', 'Culture'],
  French: ['French cinema', 'French music', 'Literature', 'Fashion', 'Food', 'Travel'],
};

const BASICS_SKILLS = ['Pronunciation', 'Reading', 'Writing', 'Grammar', 'Vocabulary', 'Listening', 'Speaking'];

export default function HomePage() {
  const {
    setIsOpen,
    isTutorSpeaking,
    memoryVersion,
    setTargetLanguage,
    setNativeLanguage,
    setFocusTrack,
    setTutorName,
    setTutorPersonality,
    setCorrectionPreference,
    openShadowCoach,
    playbackRate,
    setPlaybackRate,
    bumpMemoryVersion,
    requestedTab,
    setRequestedTab,
  } = useTutor();
  const [profile, setProfile] = useState(null);
  const [health, setHealth] = useState(null);
  const [workspaceTab, setWorkspaceTab] = useState('chat');
  const [isOnline, setIsOnline] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [setupOpen, setSetupOpen] = useState(false);
  const [isTutorRoute, setIsTutorRoute] = useState(() => window.location.pathname === '/tutor');
  const langMeta = getClientLanguageMeta(profile?.targetLanguage || 'Korean');

  const refreshProfile = useCallback(async () => {
    setError('');
    try {
      const [serviceHealth, learnerProfile] = await Promise.all([api.health(), api.getProfile()]);
      setHealth(serviceHealth);
      setProfile(learnerProfile);
      setTargetLanguage(learnerProfile.targetLanguage, { preserveConversation: true });
      setNativeLanguage(learnerProfile.nativeLanguage || 'English');
      setFocusTrack(learnerProfile.focusTrack || 'Everyday Conversation & Travel');
      setTutorName(learnerProfile.tutorName || getClientLanguageMeta(learnerProfile.targetLanguage).tutorName);
      setTutorPersonality(learnerProfile.tutorPersonality || 'warm_encouraging');
      setCorrectionPreference(learnerProfile.correctionPreference || 'balanced');
      setPlaybackRate(learnerProfile.speakingPace || 1);
    } catch (err) {
      setError(err.message || 'Could not load MumbleBee. Check that the server is running.');
    } finally {
      setLoading(false);
    }
  }, [setCorrectionPreference, setFocusTrack, setNativeLanguage, setPlaybackRate, setTargetLanguage, setTutorName, setTutorPersonality]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile, memoryVersion]);

  useEffect(() => {
    if (!requestedTab) return;
    setWorkspaceTab(requestedTab === 'learn' ? 'lessons' : requestedTab);
    setRequestedTab(null);
  }, [requestedTab, setRequestedTab]);

  useEffect(() => {
    const handleLocationChange = () => setIsTutorRoute(window.location.pathname === '/tutor');
    window.addEventListener('popstate', handleLocationChange);
    return () => window.removeEventListener('popstate', handleLocationChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    const onOnline = () => {
      setIsOnline(true);
      void api.syncPendingOfflineReviews()
        .then(() => refreshProfile())
        .catch((err) => setError(err.message || 'Could not sync offline reviews.'));
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshProfile]);

  const handleOnboardingComplete = (updatedProfile) => {
    setSetupOpen(false);
    setProfile(updatedProfile);
    setTargetLanguage(updatedProfile.targetLanguage);
    setNativeLanguage(updatedProfile.nativeLanguage || 'English');
    setFocusTrack(updatedProfile.focusTrack);
    setTutorName(updatedProfile.tutorName);
    setTutorPersonality(updatedProfile.tutorPersonality);
    setCorrectionPreference(updatedProfile.correctionPreference || 'balanced');
    setPlaybackRate(updatedProfile.speakingPace);
    bumpMemoryVersion();
    window.location.assign('/tutor');
  };

  const handleTabSelect = (tabId) => {
    if (tabId === 'chat') {
      window.location.assign('/tutor');
      return;
    }
    setWorkspaceTab(tabId);
    setIsOpen(false);
  };

  const restartSetup = async () => {
    setSetupOpen(true);
    setIsOpen(false);
  };

  const startConversation = (prompt) => {
    sessionStorage.setItem('mumblebee.tutor.initialPrompt', prompt);
    window.location.assign('/tutor');
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fff9ed]">
        <div className="flex items-center gap-3 rounded-3xl bg-white px-6 py-4 shadow-sm ring-1 ring-amber-100">
          <span className="text-sm font-semibold text-stone-700">Getting your learning space ready…</span>
        </div>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fff9ed] px-4">
        <div role="alert" className="max-w-lg rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-lg">
          <h1 className="text-xl font-bold text-stone-900">MumbleBee couldn’t connect</h1>
          <p className="mt-2 text-sm text-stone-600">{error}</p>
          <button type="button" onClick={() => void refreshProfile()} className="mt-4 rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-amber-950">
            Try again
          </button>
        </div>
      </main>
    );
  }

  if (!profile.onboardingComplete || setupOpen) {
    return (
      <OnboardingFlow
        profile={profile}
        onComplete={handleOnboardingComplete}
      />
    );
  }

  if (isTutorRoute) {
    return (
      <TutorWorkspace
        profile={profile}
        onProfileChange={(updatedProfile) => {
          setProfile(updatedProfile);
          setTargetLanguage(updatedProfile.targetLanguage);
          setNativeLanguage(updatedProfile.nativeLanguage || 'English');
          setFocusTrack(updatedProfile.focusTrack || '');
          setTutorName(updatedProfile.tutorName || '');
          setTutorPersonality(updatedProfile.tutorPersonality || 'warm_encouraging');
          setCorrectionPreference(updatedProfile.correctionPreference || 'balanced');
          setPlaybackRate(updatedProfile.speakingPace || 1);
          bumpMemoryVersion();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#fff9ed] text-stone-900">
      <header className="sticky top-0 z-30 border-b border-amber-100 bg-[#fffaf0]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="/" className="inline-flex items-center gap-2">
            <span className="text-xl font-black tracking-tight">MumbleBee</span>
          </a>

          <nav aria-label="Learning workspace" className="flex flex-wrap items-center gap-1 rounded-2xl bg-orange-100/70 p-1 text-xs font-semibold">
            {WORKSPACE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = workspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleTabSelect(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 transition sm:px-4 ${
                    active ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 text-xs">
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline ? 'Online' : 'Offline'}
            </span>
            <button type="button" onClick={() => void restartSetup()} className="inline-flex items-center gap-1 rounded-full px-3 py-2 font-semibold text-stone-600 hover:bg-white hover:text-stone-900" title="Update language and Tutor preferences">
              <Settings2 className="h-3.5 w-3.5" />
              Settings
            </button>
            <a href="/tutor" className="rounded-full bg-amber-400 px-3 py-2 font-bold text-amber-950 hover:bg-amber-300">Tutor</a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
        {health?.geminiConfigured === false && (
          <div className="mb-5 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-950">
            Add <code className="rounded bg-orange-100 px-1 py-0.5 font-mono">GEMINI_API_KEY</code> to the server environment to enable live voice, vision, translations, and vocabulary lookups.
          </div>
        )}
        {error && (
          <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {workspaceTab === 'chat' && (
          <section className="overflow-hidden rounded-[2rem] border border-orange-100 bg-white shadow-sm">
            <div className="relative overflow-hidden bg-gradient-to-br from-amber-100 via-orange-50 to-white p-7 sm:p-10">
              <div className="pointer-events-none absolute -right-10 -top-14 h-56 w-56 rounded-full bg-amber-200/50 blur-3xl" />
              <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                <div className="max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-800">Your learning space</p>
                  <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
                    Ready to practice {langMeta.label}?
                  </h1>
                  <p className="mt-3 text-stone-600">
                    {profile.tutorName || langMeta.tutorName} is your {profile.tutorPersonality.replaceAll('_', ' ')} Tutor for{' '}
                    <strong>{profile.focusTrack}</strong>. Speak naturally, play along, and tap words you want to keep.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleTabSelect('chat')}
                    className="mt-5 inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-3 text-sm font-bold text-amber-950 shadow-sm transition hover:bg-amber-300"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Open Live Voice Chat
                  </button>
                </div>
              </div>
            </div>
            <div className="grid gap-3 border-t border-orange-100 p-5 sm:grid-cols-2 sm:p-7">
              <button type="button" onClick={() => handleTabSelect('lessons')} className="rounded-2xl border border-orange-100 bg-[#fffaf0] p-4 text-left transition hover:border-amber-300 hover:bg-amber-50">
                <span className="flex items-center gap-2 font-bold"><BookOpen className="h-4 w-4 text-amber-700" /> Continue with a short lesson</span>
                <span className="mt-1 block text-xs text-stone-500">Build confidence one small step at a time.</span>
              </button>
              <button type="button" onClick={() => handleTabSelect('flashcards')} className="rounded-2xl border border-orange-100 bg-[#fffaf0] p-4 text-left transition hover:border-amber-300 hover:bg-amber-50">
                <span className="flex items-center gap-2 font-bold"><BookOpenCheck className="h-4 w-4 text-amber-700" /> Review saved flashcards</span>
                <span className="mt-1 block text-xs text-stone-500">Bring your conversation vocabulary back to life.</span>
              </button>
            </div>
            <div className="grid gap-5 border-t border-orange-100 p-5 sm:p-7 lg:grid-cols-2">
              <section>
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800"><MessageCircle className="h-4 w-4" /> Talk about anything</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {['Casual chat', 'Make friends', 'Daily life', 'Entertainment', 'Roleplay', 'Deep conversations', 'Random topic'].map((mode) => (
                    <button key={mode} type="button" onClick={() => startConversation(`Let’s have a natural ${mode.toLowerCase()} conversation in ${langMeta.label}. Keep it relaxed and help me learn along the way.`)} className="rounded-full border border-orange-100 bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-stone-700 hover:border-amber-300 hover:bg-amber-50">{mode}</button>
                  ))}
                </div>
              </section>
              <section>
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800"><Music2 className="h-4 w-4" /> Learn through your interests</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(INTEREST_IDEAS[profile.targetLanguage] || INTEREST_IDEAS.Spanish).map((interest) => (
                    <button key={interest} type="button" onClick={() => startConversation(`Let’s talk about ${interest} in ${langMeta.label}. Ask me what I like and teach me useful phrases in context.`)} className="rounded-full border border-orange-100 bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-stone-700 hover:border-amber-300 hover:bg-amber-50">{interest}</button>
                  ))}
                </div>
              </section>
            </div>
          </section>
        )}

        {workspaceTab === 'lessons' && (
          <section className="rounded-[2rem] border border-orange-100 bg-white p-4 shadow-sm sm:p-6">
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Bite-sized practice</p>
              <h1 className="mt-1 text-2xl font-black">Your {langMeta.label} learning path</h1>
            </div>
            <LearnPathView currentLevel={profile.cefrLevel || 'A1'} onLevelUpdated={() => void refreshProfile()} />
          </section>
        )}

        {workspaceTab === 'interests' && (
          <section className="rounded-[2rem] border border-orange-100 bg-white p-6 shadow-sm sm:p-8">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800"><Clapperboard className="h-4 w-4" /> Learn through shows & music</p>
            <h1 className="mt-2 text-2xl font-black">Pick something you already enjoy</h1>
            <p className="mt-2 text-sm text-stone-600">Talk about it naturally with {profile.tutorName || langMeta.tutorName}; useful words come up in context.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(INTEREST_IDEAS[profile.targetLanguage] || INTEREST_IDEAS.Spanish).map((interest) => (
                <button key={interest} type="button" onClick={() => startConversation(`Let’s talk about ${interest} in ${langMeta.label}. Start with a friendly question and teach me useful phrases naturally.`)} className="rounded-2xl border border-orange-100 bg-[#fffaf0] p-4 text-left font-bold transition hover:-translate-y-0.5 hover:border-amber-300 hover:bg-amber-50"><Sparkles className="mb-3 h-5 w-5 text-amber-700" />{interest}</button>
              ))}
            </div>
          </section>
        )}

        {workspaceTab === 'listening' && (
          <section className="mx-auto max-w-3xl rounded-[2rem] border border-orange-100 bg-white p-6 shadow-sm sm:p-9">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800"><Volume2 className="h-4 w-4" /> Listening Room</p>
            <h1 className="mt-2 text-2xl font-black">Hear the rhythm of {langMeta.label}</h1>
            <p className="mt-2 text-sm text-stone-600">Listen to a natural phrase, then shadow it with your Tutor when you’re ready.</p>
            <div className="mt-6 rounded-3xl bg-[#fffaf0] p-6 text-center">
              <p className="text-xl font-semibold text-stone-900">{langMeta.shadowDefault}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button type="button" onClick={() => void speakPhrase(langMeta.shadowDefault, { rate: playbackRate, lang: langMeta.bcp47, targetLanguage: langMeta.code })} className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-3 text-sm font-bold text-amber-950 hover:bg-amber-300"><Volume2 className="h-4 w-4" /> Listen</button>
                <button type="button" onClick={() => openShadowCoach(langMeta.shadowDefault)} className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-5 py-3 text-sm font-bold text-amber-900 hover:bg-amber-50">Listen &amp; repeat</button>
              </div>
            </div>
          </section>
        )}

        {workspaceTab === 'progress' && (
          <div className="space-y-5">
            <section className="rounded-[2rem] border border-orange-100 bg-white p-4 shadow-sm sm:p-6">
              <div className="mb-5">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Your learning journey</p>
                <h1 className="mt-1 text-2xl font-black">My Progress</h1>
              </div>
              <MemoryAnalyticsView />
            </section>
            <section className="rounded-[2rem] border border-orange-100 bg-white p-4 shadow-sm sm:p-6">
              <h2 className="mb-4 text-xl font-black">Spaced-repetition review</h2>
              <SrsReviewView />
            </section>
            <ConversationHistory />
          </div>
        )}

        {workspaceTab === 'basics' && (
          <section className="rounded-[2rem] border border-orange-100 bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Optional skill practice</p>
            <h1 className="mt-2 text-2xl font-black">Build Your Basics</h1>
            <p className="mt-2 text-sm text-stone-600">Choose a skill when you want focused practice. You can always jump back into conversation.</p>
            <button type="button" onClick={() => startConversation(`Have a relaxed conversational check-in with me in ${langMeta.label}. Adapt to how I respond, then suggest one or two basics modules that could help. Do not turn it into a test.`)} className="mt-5 rounded-full bg-amber-400 px-4 py-2.5 text-sm font-bold text-amber-950 hover:bg-amber-300">Quick conversational check-in</button>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {BASICS_SKILLS.map((skill) => (
                <button key={skill} type="button" onClick={() => startConversation(`Let’s practice ${skill.toLowerCase()} in ${langMeta.label} for a few minutes. Keep it conversational and beginner-friendly.`)} className="rounded-2xl border border-orange-100 bg-[#fffaf0] p-4 text-left font-bold hover:border-amber-300 hover:bg-amber-50">{skill}<span className="mt-1 block text-xs font-normal text-stone-500">Optional, short, and conversational</span></button>
              ))}
            </div>
          </section>
        )}

        {workspaceTab === 'flashcards' && (
          <section className="rounded-[2rem] border border-orange-100 bg-white p-4 shadow-sm sm:p-6">
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Your saved words</p>
              <h1 className="mt-1 text-2xl font-black">My Flashcards</h1>
            </div>
            <FlashcardDeck onReviewed={() => void refreshProfile()} />
          </section>
        )}

        {workspaceTab === 'interview' && <InterviewQuestionTracker />}
      </main>
    </div>
  );
}
