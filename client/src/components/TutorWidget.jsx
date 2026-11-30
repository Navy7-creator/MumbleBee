import React, { useEffect, useRef, useState } from 'react';
import { BookMarked, Camera, Gauge, Hand, MessageSquare, Mic, MicOff, Pause, PhoneOff, Send, Sparkles, Volume2, Waves, X, } from 'lucide-react';
import { api } from '@/lib/api';
import { speakPhrase } from '@/lib/audioEngine';
import { getClientLanguageMeta } from '@/lib/languages';
import { LiveBilingualTranscript } from './LiveBilingualTranscript';
import { useTutor } from './TutorProvider';
export function TutorWidget({ embedded = false }) {
    const { isOpen, setIsOpen, activeTab, setActiveTab, isConnected, liveMode, isMicActive, isTutorSpeaking, micRms, playbackRate, captions, correctionCards, dueWordsInjected, recentMemoryToast, bumpMemoryVersion, targetLanguage, nativeLanguage, tutorName, tutorPersonality, focusTrack, shadowPhrase, connectLiveSession, endVoiceSession, sessionWords, addSessionWord, isWordInSession, setShowSessionSummary, toggleMic, startMic, stopMic, sendTextPrompt, sendVideoFrameBase64, triggerBargeIn, } = useTutor();
    const langMeta = getClientLanguageMeta(targetLanguage);
    const [inputText, setInputText] = useState('');
    // Vision camera state
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const [cameraActive, setCameraActive] = useState(false);
    const [streaming1Fps, setStreaming1Fps] = useState(false);
    const [visionPrompt, setVisionPrompt] = useState(langMeta.visionPrompt);
    const [visionResult, setVisionResult] = useState(null);
    const [visionLoading, setVisionLoading] = useState(false);
    // Shadowing coach state
    const [targetShadow, setTargetShadow] = useState(shadowPhrase);
    const [spokenAttempt, setSpokenAttempt] = useState('');
    const [pronFeedback, setPronFeedback] = useState(null);
    const [pronLoading, setPronLoading] = useState(false);
    useEffect(() => {
        setTargetShadow(shadowPhrase);
    }, [shadowPhrase]);
    useEffect(() => {
        setVisionPrompt(langMeta.visionPrompt);
        setVisionResult(null);
        setPronFeedback(null);
    }, [langMeta.visionPrompt]);
    // Manage camera lifecycle when Vision tab is active
    const startCamera = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment', width: 640, height: 480 },
            });
            if (videoRef.current) {
                videoRef.current.srcObject = stream;
            }
            setCameraActive(true);
        }
        catch {
            setCameraActive(false);
        }
    };
    const stopCamera = () => {
        setStreaming1Fps(false);
        if (videoRef.current?.srcObject) {
            const stream = videoRef.current.srcObject;
            stream.getTracks().forEach((t) => t.stop());
            videoRef.current.srcObject = null;
        }
        setCameraActive(false);
    };
    useEffect(() => {
        if (!isOpen || activeTab !== 'vision') {
            stopCamera();
        }
    }, [isOpen, activeTab]);
    useEffect(() => () => {
        const stream = videoRef.current?.srcObject;
        if (stream) {
            stream.getTracks().forEach((track) => track.stop());
        }
    }, []);
    // Stream JPEG frames at 1 FPS when streaming1Fps is enabled
    useEffect(() => {
        if (!streaming1Fps || !cameraActive)
            return;
        const timer = setInterval(() => {
            if (!videoRef.current || !canvasRef.current)
                return;
            const canvas = canvasRef.current;
            canvas.width = 480;
            canvas.height = 360;
            const ctx = canvas.getContext('2d');
            if (!ctx)
                return;
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
            const b64 = dataUrl.split(',')[1];
            if (b64)
                sendVideoFrameBase64(b64);
        }, 1000);
        return () => clearInterval(timer);
    }, [streaming1Fps, cameraActive, sendVideoFrameBase64]);
    const handleSnapAndAsk = async () => {
        if (!videoRef.current || !canvasRef.current)
            return;
        const canvas = canvasRef.current;
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        const b64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
        if (!b64)
            return;
        setVisionLoading(true);
        try {
            const res = await api.tutorLookup({
                query: visionPrompt,
                imageBase64: b64,
                mimeType: 'image/jpeg',
                saveToSrs: true,
            });
            setVisionResult(res);
            bumpMemoryVersion();
            void speakPhrase(res.wordOrPhrase, { rate: playbackRate, lang: langMeta.bcp47, targetLanguage });
        }
        catch (err) {
            setVisionResult({
                wordOrPhrase: 'Lookup unavailable',
                nativeTranslation: err.message,
                ipa: '',
                spokenFriendTip: 'Add GEMINI_API_KEY in .env to enable live camera object lookups.',
                examples: [],
            });
        }
        finally {
            setVisionLoading(false);
        }
    };
    const handleImageUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file)
            return;
        const reader = new FileReader();
        reader.onload = async () => {
            const resultStr = String(reader.result || '');
            const b64 = resultStr.split(',')[1];
            if (!b64)
                return;
            setVisionLoading(true);
            try {
                const res = await api.tutorLookup({
                    query: visionPrompt,
                    imageBase64: b64,
                    mimeType: file.type || 'image/jpeg',
                    saveToSrs: true,
                });
                setVisionResult(res);
                bumpMemoryVersion();
                void speakPhrase(res.wordOrPhrase, { rate: playbackRate, lang: langMeta.bcp47, targetLanguage });
            }
            catch (err) {
                setVisionResult({
                    wordOrPhrase: 'Lookup unavailable',
                    nativeTranslation: err.message,
                    ipa: '',
                    spokenFriendTip: 'Add GEMINI_API_KEY in .env to enable live image lookups.',
                    examples: [],
                });
            }
            finally {
                setVisionLoading(false);
            }
        };
        reader.readAsDataURL(file);
    };
    const handleShadowEvaluate = async () => {
        if (!targetShadow.trim())
            return;
        setPronLoading(true);
        try {
            const res = await api.evaluatePronunciation({
                targetPhrase: targetShadow,
                spokenTranscript: spokenAttempt || targetShadow,
            });
            setPronFeedback(res);
            bumpMemoryVersion();
        }
        catch (err) {
            setPronFeedback({
                overallScore: 0,
                heardTranscript: spokenAttempt || '(none)',
                syllables: [],
                coachingTip: err.message,
            });
        }
        finally {
            setPronLoading(false);
        }
    };
    const handleSendText = async (e) => {
        e.preventDefault();
        if (!inputText.trim())
            return;
        const msg = inputText;
        setInputText('');
        await sendTextPrompt(msg);
    };
    return (<div className={embedded ? 'flex h-full min-h-0 w-full flex-col' : 'fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3'}>
      {/* Memory Extraction Toast */}
      {recentMemoryToast && (<div className="flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white shadow-lg">
          <Sparkles className="h-3.5 w-3.5"/>
          <span>{recentMemoryToast}</span>
        </div>)}

      {/* Floating Tutor Chat */}
      {(isOpen || embedded) && (<div className={embedded
            ? 'flex min-h-[70vh] w-full flex-1 flex-col overflow-hidden rounded-[2rem] border border-orange-100 bg-white shadow-sm'
            : 'flex h-[620px] max-h-[calc(100vh-7rem)] w-[450px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 shadow-2xl backdrop-blur-xl'}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/40">
                <Sparkles className="h-4 w-4 text-orange-300" />
                {isConnected && (<span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-900"/>)}
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <span>{tutorName || langMeta.tutorName} · Tutor</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                    {liveMode === 'gemini-live' ? 'Gemini 3.8 Live' : langMeta.code}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  {isMicActive
                ? 'Listening · Speak anytime to barge-in'
                : isTutorSpeaking
                    ? 'Speaking · Tap Interrupt or speak'
                    : `Ctrl+M for mic · ${focusTrack}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {sessionWords.length > 0 && (<button type="button" onClick={() => setShowSessionSummary(true)} title="Review Session Words & Generate Flashcards" className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30">
                  <BookMarked className="h-3 w-3"/>
                  {sessionWords.length}
                </button>)}
              {!embedded && <button type="button" onClick={() => setIsOpen(false)} className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white" aria-label="Close Tutor chat">
                <X className="h-4 w-4"/>
              </button>}
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 border-b border-slate-100 bg-slate-50/70 p-1 text-xs font-medium">
            {[
                { id: 'voice', label: 'Live Voice Chat', icon: MessageSquare },
                { id: 'vision', label: 'Camera Vision', icon: Camera },
                { id: 'shadow', label: 'Shadow Coach', icon: Sparkles },
            ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (<button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={`flex items-center justify-center gap-1.5 rounded-xl py-1.5 transition ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                  <Icon className="h-3.5 w-3.5"/>
                  {tab.label}
                </button>);
            })}
          </div>

          {/* Tier 3 Organic Reinforcement Banner */}
          {dueWordsInjected.length > 0 && (<div className="flex items-center gap-1.5 overflow-x-auto border-b border-amber-100 bg-amber-50/80 px-3 py-1.5 text-[11px] text-amber-900">
              <span className="shrink-0 font-semibold">Weaving in:</span>
              {dueWordsInjected.map((w) => (<span key={w.id} className="shrink-0 rounded-full bg-white px-2 py-0.5 font-medium text-amber-800 ring-1 ring-amber-200">
                  {w.wordOrPhrase}
                </span>))}
            </div>)}
          {liveMode === 'text-only' && (<div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              Voice has had a full day. Your learning progress is safe—keep going here in text, and come back for voice later.
            </div>)}

          {/* Tab Body */}
          {activeTab === 'voice' && (<div className="flex flex-1 flex-col overflow-hidden">
              <LiveBilingualTranscript
                captions={captions}
                correctionCards={correctionCards}
                targetLanguage={langMeta.code}
                supportLanguage={nativeLanguage}
                tutorName={tutorName || langMeta.tutorName}
                bcp47={langMeta.bcp47}
                playbackRate={playbackRate}
                quickChips={langMeta.quickChips}
                onSendPrompt={(chip) => void sendTextPrompt(chip)}
                onWordInteracted={addSessionWord}
                isWordInSession={isWordInSession}
              />

              {/* Voice Controls + End Session + Text Input */}
              <div className="border-t border-slate-100 bg-white p-3">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <button type="button" disabled={liveMode === 'text-only'} onClick={() => void toggleMic()} className={`flex flex-1 items-center justify-center gap-2 rounded-2xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${isMicActive
                    ? 'bg-orange-600 text-white shadow-md shadow-orange-200'
                    : 'bg-slate-900 text-white hover:bg-slate-800'}`}>
                    {isMicActive ? (<>
                        <MicOff className="h-3.5 w-3.5"/>
                        <span>Live Mic On ({Math.min(100, Math.round(micRms * 500))}%)</span>
                      </>) : (<>
                        {liveMode === 'text-only' ? <MicOff className="h-3.5 w-3.5"/> : <Mic className="h-3.5 w-3.5"/>}
                        <span>{liveMode === 'text-only' ? 'Voice is resting today' : 'Hands-Free Voice'}</span>
                      </>)}
                  </button>

                  <button type="button" disabled={liveMode === 'text-only'} onMouseDown={() => void startMic()} onMouseUp={() => stopMic()} onTouchStart={() => void startMic()} onTouchEnd={() => stopMic()} className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 active:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50" title="Hold to talk, release to send">
                    <Hand className="h-3.5 w-3.5"/>
                    Hold PTT
                  </button>

                  {isTutorSpeaking && (<button type="button" onClick={triggerBargeIn} className="flex items-center gap-1 rounded-2xl bg-rose-100 px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-200" title="Flush playback & interrupt">
                      <Pause className="h-3.5 w-3.5"/>
                      Barge-In
                    </button>)}

                  {(isConnected || captions.length > 0 || sessionWords.length > 0) && (<button type="button" onClick={endVoiceSession} className="flex items-center gap-1 rounded-2xl bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100" title="End voice chat and review words learned">
                      <PhoneOff className="h-3.5 w-3.5"/>
                      End
                    </button>)}
                </div>

                <form onSubmit={handleSendText} className="flex items-center gap-2">
                  <input type="text" value={inputText} onChange={(e) => setInputText(e.target.value)} placeholder='Ask "How do you say..." or chat...' className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"/>
                  <button type="submit" className="rounded-xl bg-indigo-600 p-2 text-white hover:bg-indigo-700" aria-label="Send message">
                    <Send className="h-3.5 w-3.5"/>
                  </button>
                </form>
              </div>
            </div>)}

          {/* Vision Tab */}
          {activeTab === 'vision' && (<div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5 text-xs">
              <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-900">
                <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover"/>
                <canvas ref={canvasRef} className="hidden"/>
                {!cameraActive && (<div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Camera className="h-8 w-8 opacity-70"/>
                    <button type="button" onClick={() => void startCamera()} className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-slate-900">
                      Enable Camera
                    </button>
                  </div>)}
                {streaming1Fps && (<span className="absolute left-2.5 top-2.5 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Streaming 1 FPS to Gemini Live
                  </span>)}
              </div>

              <input type="text" value={visionPrompt} onChange={(e) => setVisionPrompt(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" placeholder={langMeta.visionPrompt}/>

              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!cameraActive || visionLoading} onClick={() => void handleSnapAndAsk()} className="flex-1 rounded-xl bg-orange-600 px-3 py-2 font-semibold text-white disabled:opacity-50">
                  {visionLoading ? 'Analyzing...' : 'Snap & Ask'}
                </button>
                <button type="button" disabled={!cameraActive} onClick={() => {
                    if (!isConnected)
                        void connectLiveSession();
                    setStreaming1Fps((v) => !v);
                }} className={`rounded-xl px-3 py-2 font-semibold ring-1 disabled:opacity-50 ${streaming1Fps
                    ? 'bg-rose-50 text-rose-700 ring-rose-200'
                    : 'bg-slate-50 text-slate-700 ring-slate-200'}`}>
                  {streaming1Fps ? 'Stop 1 FPS' : 'Stream 1 FPS'}
                </button>
                <label className="cursor-pointer rounded-xl bg-slate-100 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-200">
                  Upload Photo
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden"/>
                </label>
              </div>

              {visionResult && (<div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{visionResult.wordOrPhrase}</p>
                      <p className="font-mono text-[11px] text-emerald-700">/{visionResult.ipa}/</p>
                    </div>
                    <button type="button" onClick={() => void speakPhrase(visionResult.wordOrPhrase, {
                        rate: playbackRate,
                        lang: langMeta.bcp47,
                    })} className="rounded-full bg-white p-2 text-emerald-700 ring-1 ring-emerald-200">
                      <Volume2 className="h-4 w-4"/>
                    </button>
                  </div>
                  <p className="mt-1 font-semibold text-emerald-900">{visionResult.nativeTranslation}</p>
                  <p className="mt-1 text-slate-700">{visionResult.spokenFriendTip}</p>
                  {visionResult.examples?.map((ex, i) => (<p key={i} className="mt-1.5 rounded-lg bg-white/80 px-2 py-1 text-[11px]">
                      <span className="font-semibold">{ex.target}</span> — {ex.native}
                    </p>))}
                </div>)}
            </div>)}

          {/* Shadowing & Pronunciation Coach Tab */}
          {activeTab === 'shadow' && (<div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5 text-xs">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Target Phrase to Shadow
                </label>
                <textarea rows={2} value={targetShadow} onChange={(e) => setTargetShadow(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 text-sm font-semibold text-slate-900"/>
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" onClick={() => void speakPhrase(targetShadow, { rate: 1.0, lang: langMeta.bcp47 })} className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1 font-medium text-white">
                    <Volume2 className="h-3.5 w-3.5"/> Listen 1.0x
                  </button>
                  <button type="button" onClick={() => void speakPhrase(targetShadow, { rate: 0.75, lang: langMeta.bcp47 })} className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 font-medium text-amber-900">
                    <Gauge className="h-3.5 w-3.5"/> Listen 0.75x
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-600">
                  Your Spoken Attempt / Phonetic Transcript
                </label>
                <input type="text" value={spokenAttempt} onChange={(e) => setSpokenAttempt(e.target.value)} placeholder="Speak via Live Mic or type what you pronounced..." className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"/>
                <button type="button" disabled={pronLoading} onClick={() => void handleShadowEvaluate()} className="mt-2 w-full rounded-xl bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                  {pronLoading ? 'Scoring Syllables...' : 'Analyze Pronunciation & Repeat'}
                </button>
              </div>

              {pronFeedback && (<div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">Syllable Breakdown</span>
                    <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 font-bold text-white">
                      {pronFeedback.overallScore}/100
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {pronFeedback.syllables.map((s, idx) => (<div key={idx} className={`rounded-xl px-2 py-1 ring-1 ${s.status === 'accurate'
                            ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
                            : s.status === 'needs_polish'
                                ? 'bg-amber-50 text-amber-900 ring-amber-200'
                                : 'bg-rose-50 text-rose-900 ring-rose-200'}`} title={s.note}>
                        <div className="font-semibold">{s.segment}</div>
                        <div className="font-mono text-[10px] opacity-80">/{s.ipa}/</div>
                      </div>))}
                  </div>
                  <p className="text-slate-700">{pronFeedback.coachingTip}</p>
                </div>)}
            </div>)}
        </div>)}

      {/* Floating Tutor Orb */}
      {!embedded && <button type="button" onClick={() => setIsOpen(!isOpen)} className="group relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-orange-400 to-amber-500 text-white shadow-xl transition hover:scale-105 active:scale-95" aria-label="Toggle MumbleBee Tutor">
        {isMicActive && (<span className="animate-pulse-ring absolute inset-0 rounded-full bg-orange-400"/>)}
        <div className="relative flex flex-col items-center">
          {isMicActive ? <Mic className="h-6 w-6"/> : <Sparkles className="h-6 w-6"/>}
          <span className="text-[9px] font-bold uppercase tracking-wider">Tutor</span>
        </div>
      </button>}
    </div>);
}
