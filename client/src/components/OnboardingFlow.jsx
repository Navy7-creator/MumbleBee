import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronRight, LoaderCircle, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { getClientLanguageMeta, LANGUAGES } from '@/lib/languages';
import {
  CORE_LANGUAGE_OPTIONS,
  getFocusTracks,
  getMoreLanguageOptions,
  getTutorNamePresets,
  SPEAKING_PACES,
  TUTOR_PERSONALITIES,
} from '@/lib/onboarding';
import { MumbleBeeMascot } from './MumbleBeeMascot';

function LanguageCard({ language, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`group rounded-3xl border p-5 text-left shadow-sm transition-all hover:-translate-y-1 hover:shadow-lg ${
        selected
          ? 'border-amber-400 bg-amber-50 shadow-amber-100 ring-2 ring-amber-200'
          : 'border-orange-100 bg-white/90 hover:border-amber-300'
      }`}
    >
      <span className="text-4xl" aria-hidden="true">{language.flag || getClientLanguageMeta(language.code).flag}</span>
      <span className="mt-4 block text-lg font-bold text-stone-900">{language.label}</span>
      <span className="mt-1 block text-sm text-stone-500">{language.nativeLabel}</span>
    </button>
  );
}

export function OnboardingFlow({ profile, onComplete }) {
  const [step, setStep] = useState(1);
  const [language, setLanguage] = useState(
    profile.onboardingComplete ? profile.targetLanguage : 'Korean',
  );
  const [focusTrack, setFocusTrack] = useState(
    profile.focusTrack || getFocusTracks(profile.onboardingComplete ? profile.targetLanguage : 'Korean')[0],
  );
  const initialNames = getTutorNamePresets(language);
  const [tutorName, setTutorName] = useState(profile.tutorName || initialNames[0]);
  const [personality, setPersonality] = useState(profile.tutorPersonality || 'warm_encouraging');
  const [pace, setPace] = useState(profile.speakingPace || 1);
  const [correctionPreference, setCorrectionPreference] = useState(profile.correctionPreference || 'balanced');
  const [showMoreLanguages, setShowMoreLanguages] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const languageMeta = getClientLanguageMeta(language);
  const namePresets = useMemo(() => getTutorNamePresets(language), [language]);
  const focusTracks = useMemo(() => getFocusTracks(language), [language]);
  const moreLanguageOptions = useMemo(() => getMoreLanguageOptions(), []);
  const selectedPersonality = TUTOR_PERSONALITIES.find((item) => item.id === personality);

  const chooseLanguage = (code) => {
    const nextTracks = getFocusTracks(code);
    setLanguage(code);
    setFocusTrack(nextTracks[0]);
    setTutorName(getTutorNamePresets(code)[0]);
  };

  const finishSetup = async () => {
    setSaving(true);
    setError('');
    try {
      const updated = await api.updateProfile({
        targetLanguage: language,
        focusTrack,
        tutorName: tutorName.trim(),
        tutorPersonality: personality,
        speakingPace: pace,
        correctionPreference,
        onboardingComplete: true,
      });
      onComplete(updated);
    } catch (err) {
      setError(err.message || 'Could not save your Tutor preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-[#fff9ed] px-4 py-8 text-stone-900 sm:px-8">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 overflow-hidden opacity-70">
        <svg viewBox="0 0 1440 240" preserveAspectRatio="none" className="h-full w-full">
          <path d="M0 120 C240 220 410 0 690 110 C940 210 1190 25 1440 125 L1440 0 L0 0Z" fill="#ffedbd" />
          <path d="M0 175 C260 90 470 230 760 145 C1040 65 1240 220 1440 145 L1440 0 L0 0Z" fill="#fff3d4" />
        </svg>
      </div>
      <div className="mx-auto max-w-4xl">
        <header className="mb-9 flex items-center justify-between">
          <a href="/" className="inline-flex items-center gap-2 text-lg font-black tracking-tight">
            <MumbleBeeMascot className="h-12 w-14" />
            <span>MumbleBee</span>
          </a>
          <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
            Step {step} of 3
          </span>
        </header>

        <div className="mb-8 flex gap-2" aria-label="Setup progress">
          {[1, 2, 3].map((item) => (
            <span
              key={item}
              className={`h-1.5 flex-1 rounded-full ${item <= step ? 'bg-amber-400' : 'bg-amber-100'}`}
            />
          ))}
        </div>

        <section className="rounded-[2rem] border border-orange-100 bg-white/90 p-6 shadow-[0_24px_70px_-35px_rgba(146,64,14,0.3)] sm:p-9">
          {step === 1 && (
            <>
              <div className="mb-6 flex items-center gap-3">
                <MumbleBeeMascot mood="playful" />
                <div>
                  <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">A little language, a lot of life</p>
                  <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">Where shall we start?</h1>
                  <p className="mt-2 text-stone-600">Pick a language and we’ll shape your learning around you.</p>
                </div>
              </div>
              {profile.onboardingComplete && (
                <button type="button" onClick={() => onComplete(profile)} className="mb-4 rounded-full border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-900 hover:bg-amber-50">
                  Continue learning
                </button>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {CORE_LANGUAGE_OPTIONS.map((item) => (
                  <LanguageCard
                    key={item.code}
                    language={item}
                    selected={language === item.code}
                    onSelect={() => chooseLanguage(item.code)}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowMoreLanguages((open) => !open)}
                className="mt-4 inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-bold text-amber-800 hover:bg-amber-50"
                aria-expanded={showMoreLanguages}
              >
                {showMoreLanguages ? '− Hide other languages' : '+ More Languages'}
                <ChevronRight className={`h-4 w-4 transition-transform ${showMoreLanguages ? 'rotate-90' : ''}`} />
              </button>
              {showMoreLanguages && (
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {moreLanguageOptions.map((item) => (
                    <LanguageCard
                      key={item.code}
                      language={item}
                      selected={language === item.code}
                      onSelect={() => chooseLanguage(item.code)}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">Your kind of practice</p>
              <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">What do you want to focus on?</h1>
              <p className="mt-2 text-stone-600">Choose a track for {languageMeta.label}. You can change it later.</p>
              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                {focusTracks.map((track, index) => (
                  <button
                    key={track}
                    type="button"
                    onClick={() => setFocusTrack(track)}
                    aria-pressed={focusTrack === track}
                    className={`rounded-3xl border p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
                      focusTrack === track
                        ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-200'
                        : 'border-orange-100 bg-white hover:border-amber-300'
                    }`}
                    style={{ transform: focusTrack === track ? 'rotate(0deg)' : `rotate(${index % 2 ? '0.2deg' : '-0.2deg'})` }}
                  >
                    <span className="flex items-center justify-between gap-3 font-bold">
                      {track}
                      {focusTrack === track && <Check className="h-5 w-5 shrink-0 text-amber-700" />}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-amber-700">Make it yours</p>
              <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Meet your Tutor</h1>
              <p className="mt-2 text-stone-600">Choose a name, personality, and speaking pace for your {languageMeta.label} sessions.</p>

              <div className="mt-6">
                <label htmlFor="tutor-name" className="text-sm font-bold">Tutor name</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {namePresets.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setTutorName(name)}
                      className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${
                        tutorName === name
                          ? 'bg-amber-400 text-amber-950 ring-amber-500'
                          : 'bg-white text-stone-700 ring-stone-200 hover:bg-amber-50'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <input
                  id="tutor-name"
                  value={tutorName}
                  onChange={(event) => setTutorName(event.target.value)}
                  maxLength={80}
                  className="mt-3 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-amber-400 focus:ring-4 focus:ring-amber-100"
                  placeholder="Or type any name"
                />
              </div>

              <fieldset className="mt-7">
                <legend className="text-sm font-bold">Tutor personality</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {TUTOR_PERSONALITIES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPersonality(item.id)}
                      aria-pressed={personality === item.id}
                      className={`rounded-2xl border p-3 text-left transition ${
                        personality === item.id
                          ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-100'
                          : 'border-stone-200 bg-white hover:border-amber-300'
                      }`}
                    >
                      <span className="font-bold">{item.icon} {item.title}</span>
                      <span className="mt-1 block text-xs text-stone-500">{item.detail}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="mt-7">
                <legend className="text-sm font-bold">Speaking pace</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {SPEAKING_PACES.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setPace(option.value)}
                      aria-pressed={pace === option.value}
                      className={`rounded-2xl border p-3 text-left transition ${
                        pace === option.value
                          ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-100'
                          : 'border-stone-200 bg-white hover:border-amber-300'
                      }`}
                    >
                      <span className="block font-bold">{option.title}</span>
                      <span className="mt-1 block text-xs text-stone-500">{option.description}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="mt-7">
                <legend className="text-sm font-bold">How should your Tutor correct you?</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {[
                    { id: 'gentle', title: 'Gentle', detail: 'Only important mistakes' },
                    { id: 'balanced', title: 'Balanced', detail: 'Grammar and natural phrasing' },
                    { id: 'detailed', title: 'Detailed', detail: 'Brief explanations too' },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setCorrectionPreference(mode.id)}
                      aria-pressed={correctionPreference === mode.id}
                      className={`rounded-2xl border p-3 text-left transition ${correctionPreference === mode.id ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-100' : 'border-stone-200 bg-white hover:border-amber-300'}`}
                    >
                      <span className="block font-bold">{mode.title}</span>
                      <span className="mt-1 block text-xs text-stone-500">{mode.detail}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              {selectedPersonality && (
                <p className="mt-4 rounded-2xl bg-orange-50 px-4 py-3 text-sm text-orange-950">
                  <Sparkles className="mr-1 inline h-4 w-4" />
                  {tutorName || 'Your Tutor'} is ready to explore <strong>{focusTrack}</strong> with a{' '}
                  {selectedPersonality.title.toLowerCase()} vibe.
                </p>
              )}
            </>
          )}

          {error && (
            <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </p>
          )}

          <div className="mt-8 flex items-center justify-between border-t border-orange-100 pt-5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((current) => current - 1)}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-50"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            ) : <span />}
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((current) => current + 1)}
                className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-3 text-sm font-bold text-amber-950 shadow-sm transition hover:bg-amber-300"
              >
                Continue <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving || !tutorName.trim()}
                onClick={() => void finishSetup()}
                className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-3 text-sm font-bold text-amber-950 shadow-sm transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {saving ? 'Saving your setup…' : 'Enter your learning space'}
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
