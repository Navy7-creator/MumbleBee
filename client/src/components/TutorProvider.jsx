import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { WS_BASE, api } from '@/lib/api';
import { LiveAudioEngine } from '@/lib/audioEngine';
import { getClientLanguageMeta } from '@/lib/languages';
const TutorContext = createContext(null);
const CURRENT_CONVERSATION_STORAGE_KEY = 'mumblebee.currentConversation.v1';

function readStoredConversation() {
    if (typeof window === 'undefined') {
        return null;
    }
    try {
        const stored = window.sessionStorage.getItem(CURRENT_CONVERSATION_STORAGE_KEY);
        if (!stored) {
            return null;
        }
        const conversation = JSON.parse(stored);
        if (!conversation || typeof conversation !== 'object' || !Array.isArray(conversation.captions)) {
            return null;
        }
        return {
            sessionId: typeof conversation.sessionId === 'string' ? conversation.sessionId : null,
            targetLanguage: typeof conversation.targetLanguage === 'string' ? conversation.targetLanguage : null,
            captions: conversation.captions
                .filter((caption) => caption && typeof caption === 'object')
                .slice(-40),
        };
    }
    catch (error) {
        console.warn('[tutor] Could not restore the current conversation:', error);
        return null;
    }
}

export function useTutor() {
    const ctx = useContext(TutorContext);
    if (!ctx) {
        throw new Error('useTutor must be used within TutorProvider');
    }
    return ctx;
}
export function TutorProvider({ children }) {
    const [storedConversation] = useState(readStoredConversation);
    const [isOpen, setIsOpen] = useState(false);
    const [activeTab, setActiveTab] = useState('voice');
    const [isConnected, setIsConnected] = useState(false);
    const [liveMode, setLiveMode] = useState('disconnected');
    const [isMicActive, setIsMicActive] = useState(false);
    const [isTutorSpeaking, setIsTutorSpeaking] = useState(false);
    const [playbackRate, setPlaybackRateState] = useState(1.0);
    const [captions, setCaptions] = useState(() => storedConversation?.captions || []);
    const [correctionCards, setCorrectionCards] = useState([]);
    const [dueWordsInjected, setDueWordsInjected] = useState([]);
    const [recentMemoryToast, setRecentMemoryToast] = useState(null);
    const [memoryVersion, setMemoryVersion] = useState(0);
    const [screenContext, setScreenContext] = useState('Learning Path');
    const [activeLessonId, setActiveLessonId] = useState(null);
    const [targetLanguage, setTargetLanguageState] = useState(() => storedConversation?.targetLanguage || 'Spanish');
    const [nativeLanguage, setNativeLanguage] = useState('English');
    const [focusTrack, setFocusTrack] = useState('Everyday Conversation & Travel');
    const [tutorName, setTutorName] = useState('Mateo');
    const [tutorPersonality, setTutorPersonality] = useState('warm_encouraging');
    const [correctionPreference, setCorrectionPreference] = useState('balanced');
    const [shadowPhrase, setShadowPhrase] = useState(() => getClientLanguageMeta(storedConversation?.targetLanguage || 'Spanish').shadowDefault);
    const targetLanguageRef = useRef(storedConversation?.targetLanguage || 'Spanish');
    const [sessionWords, setSessionWords] = useState([]);
    const [showSessionSummary, setShowSessionSummary] = useState(false);
    const [requestedTab, setRequestedTab] = useState(null);
    const setTargetLanguage = useCallback((lang, { preserveConversation = false } = {}) => {
        if (targetLanguageRef.current === lang) {
            return;
        }
        targetLanguageRef.current = lang;
        sessionIdRef.current = `sk-${Date.now()}`;
        setTargetLanguageState(lang);
        setShadowPhrase(getClientLanguageMeta(lang).shadowDefault);
        if (!preserveConversation) {
            setCaptions([]);
            setCorrectionCards([]);
            setDueWordsInjected([]);
            setSessionWords([]);
            setShowSessionSummary(false);
        }
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.close();
            wsRef.current = null;
            setIsConnected(false);
            setLiveMode('disconnected');
        }
    }, []);
    const wsRef = useRef(null);
    const audioRef = useRef(null);
    const sessionIdRef = useRef(storedConversation?.sessionId || `sk-${Date.now()}`);
    const tutorSpeakTimeoutRef = useRef(null);
    const assistantTurnActiveRef = useRef(false);
    const persistedConversationRef = useRef('');
    const bumpMemoryVersion = useCallback(() => {
        setMemoryVersion((v) => v + 1);
    }, []);
    useEffect(() => {
        const persistedCaptions = captions.map(({ audioChunksBase64, ...caption }) => caption);
        const snapshot = JSON.stringify({
            sessionId: sessionIdRef.current,
            targetLanguage,
            captions: persistedCaptions,
        });
        if (snapshot === persistedConversationRef.current) {
            return;
        }
        try {
            window.sessionStorage.setItem(CURRENT_CONVERSATION_STORAGE_KEY, snapshot);
            persistedConversationRef.current = snapshot;
        }
        catch (error) {
            console.warn('[tutor] Could not save the current conversation:', error);
        }
    }, [captions, targetLanguage]);
    const setPlaybackRate = useCallback((rate) => {
        setPlaybackRateState(rate);
        audioRef.current?.setPlaybackRate(rate);
    }, []);
    const triggerBargeIn = useCallback(() => {
        assistantTurnActiveRef.current = false;
        audioRef.current?.flushPlayback();
        setIsTutorSpeaking(false);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'barge_in' }));
        }
    }, []);
    const addSessionWord = useCallback((wordPayload, source = 'transcript_click') => {
        if (!wordPayload) return;
        const targetWord = (wordPayload.targetWord || wordPayload.wordOrPhrase || wordPayload.koreanWord || wordPayload.surfaceForm || '').trim();
        if (!targetWord) return;
        setSessionWords((prev) => {
            const existsIdx = prev.findIndex(
                (w) =>
                    w.targetWord.toLowerCase() === targetWord.toLowerCase() ||
                    (wordPayload.surfaceForm && w.surfaceForm?.toLowerCase() === wordPayload.surfaceForm.toLowerCase())
            );
            const normalizedEntry = {
                targetWord,
                wordOrPhrase: targetWord,
                surfaceForm: wordPayload.surfaceForm || targetWord,
                dictionaryForm: wordPayload.dictionaryForm || wordPayload.koreanWord || targetWord,
                koreanWord: wordPayload.koreanWord || targetWord,
                romanization: wordPayload.romanization || '',
                pronunciationGuide: wordPayload.pronunciationGuide || '',
                phoneticNotes: wordPayload.phoneticNotes || '',
                ipa: wordPayload.ipa || '',
                pronunciationAudioUrl: wordPayload.pronunciationAudioUrl || wordPayload.audioUrl || '',
                audioBase64: wordPayload.audioBase64 || '',
                englishMeaning: wordPayload.englishMeaning || wordPayload.nativeTranslation || '',
                wordType: wordPayload.wordType || wordPayload.partOfSpeech || 'Word',
                exampleTarget: wordPayload.exampleTarget || wordPayload.exampleKorean || wordPayload.contextSentence || '',
                exampleTranslation: wordPayload.exampleTranslation || wordPayload.exampleEnglish || '',
                exampleKorean: wordPayload.exampleKorean || wordPayload.exampleTarget || wordPayload.contextSentence || '',
                exampleEnglish: wordPayload.exampleEnglish || wordPayload.exampleTranslation || '',
                source: wordPayload.source || source,
                interactedAt: new Date().toISOString(),
            };
            if (existsIdx >= 0) {
                const next = [...prev];
                next[existsIdx] = {
                    ...next[existsIdx],
                    ...normalizedEntry,
                    // Preserve transcript_click priority if user clicked it
                    source: next[existsIdx].source === 'transcript_click' ? 'transcript_click' : normalizedEntry.source,
                };
                return next;
            }
            return [normalizedEntry, ...prev];
        });
    }, []);

    const isWordInSession = useCallback((word) => {
        const clean = (word || '').trim().toLowerCase();
        if (!clean) return false;
        return sessionWords.some(
            (w) => w.targetWord.toLowerCase() === clean || (w.surfaceForm || '').toLowerCase() === clean
        );
    }, [sessionWords]);

    const clearSession = useCallback(() => {
        setCaptions([]);
        setCorrectionCards([]);
        setSessionWords([]);
        setShowSessionSummary(false);
        sessionIdRef.current = `sk-${Date.now()}`;
    }, []);

    const appendOrUpdateCaption = useCallback((speaker, targetText, isFinal, turnId, supportTranslation = '', explicitId = null, pronunciationGuide = '') => {
        const bubbleId = explicitId || `${turnId}-${speaker}`;
        setCaptions((prev) => {
            const idx = prev.findIndex((c) => c.id === bubbleId);
            if (idx >= 0) {
                const next = [...prev];
                const existing = next[idx];
                const resolvedTarget = targetText || existing.targetText || existing.koreanText || existing.text || '';
                const resolvedTranslation =
                    supportTranslation !== undefined && supportTranslation !== ''
                        ? supportTranslation
                        : existing.supportTranslation || existing.englishTranslation || '';
                next[idx] = {
                    ...existing,
                    text: resolvedTarget,
                    targetText: resolvedTarget,
                    koreanText: resolvedTarget,
                    supportTranslation: resolvedTranslation,
                    englishTranslation: resolvedTranslation,
                    pronunciationGuide: pronunciationGuide || existing.pronunciationGuide || '',
                    isFinal: existing.isFinal || Boolean(isFinal),
                };
                return next.slice(-40);
            }
            return [
                ...prev.slice(-39),
                {
                    id: bubbleId,
                    speaker,
                    text: targetText,
                    targetText,
                    koreanText: targetText,
                    supportTranslation: supportTranslation || '',
                    englishTranslation: supportTranslation || '',
                    pronunciationGuide,
                    isFinal: Boolean(isFinal),
                    timestamp: new Date().toISOString(),
                    audioChunksBase64: [],
                },
            ];
        });
    }, []);
    const attachAudioToLatestTutorCaption = useCallback((b64) => {
        setCaptions((prev) => {
            const idx = [...prev].reverse().findIndex((c) => c.speaker === 'tutor');
            if (idx < 0)
                return prev;
            const realIdx = prev.length - 1 - idx;
            const next = [...prev];
            const existing = next[realIdx];
            next[realIdx] = {
                ...existing,
                audioChunksBase64: [...(existing.audioChunksBase64 || []), b64],
            };
            return next;
        });
    }, []);
    const connectLiveSession = useCallback(async () => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
            return liveMode === 'gemini-live';
        if (!audioRef.current) {
            audioRef.current = new LiveAudioEngine();
        }
        await audioRef.current.initPlayback();
        audioRef.current.setPlaybackRate(playbackRate);
        return await new Promise((resolve) => {
            const ws = new WebSocket(`${WS_BASE}/ws/tutor`);
            wsRef.current = ws;
            ws.onopen = () => {
                ws.send(JSON.stringify({
                    type: 'start',
                    lessonId: activeLessonId || undefined,
                    screenContext,
                    resumeSessionId: sessionIdRef.current,
                }));
            };
            ws.onmessage = (evt) => {
                const msg = JSON.parse(evt.data);
                if (import.meta.env.DEV) {
                    console.debug('[tutor] websocket message', msg.type, msg);
                }
                switch (msg.type) {
                    case 'session_ready':
                        sessionIdRef.current = msg.sessionId;
                        setIsConnected(true);
                        setLiveMode(msg.mode || 'gemini-live');
                        if (Array.isArray(msg.previousTurns)) {
                            for (const turn of msg.previousTurns) {
                                appendOrUpdateCaption(
                                    turn.speaker === 'tutor' ? 'tutor' : 'user',
                                    turn.targetText || turn.text || '',
                                    true,
                                    turn.turnId || 'restored',
                                    turn.englishText || '',
                                    turn.id || null,
                                    ''
                                );
                            }
                        }
                        if (msg.mode === 'text-only') {
                            audioRef.current?.stopMicCapture();
                            setIsMicActive(false);
                        }
                        setDueWordsInjected(msg.dueWords || []);
                        if (msg.message) {
                            appendOrUpdateCaption('tutor', msg.message, true, `notice-${Date.now()}`);
                        }
                        resolve(msg.mode === 'gemini-live');
                        break;
                    case 'audio':
                        assistantTurnActiveRef.current = true;
                        audioRef.current?.enqueuePcm24k(msg.data);
                        attachAudioToLatestTutorCaption(msg.data);
                        setIsTutorSpeaking(true);
                        if (tutorSpeakTimeoutRef.current)
                            clearTimeout(tutorSpeakTimeoutRef.current);
                        tutorSpeakTimeoutRef.current = setTimeout(() => setIsTutorSpeaking(false), 900);
                        break;
                    case 'transcript':
                        appendOrUpdateCaption(
                            msg.speaker,
                            msg.targetText ?? msg.koreanText ?? msg.text ?? '',
                            Boolean(msg.isFinal),
                            msg.turnId || 't',
                            msg.supportTranslation ?? msg.englishText ?? msg.englishTranslation ?? '',
                            msg.id || null,
                            msg.pronunciationGuide || ''
                        );
                        break;
                    case 'interrupted':
                        assistantTurnActiveRef.current = false;
                        audioRef.current?.flushPlayback();
                        setIsTutorSpeaking(false);
                        break;
                    case 'turn_complete':
                        assistantTurnActiveRef.current = false;
                        setIsTutorSpeaking(false);
                        break;
                    case 'memory_extracted': {
                        const saved = (msg.savedVocabulary || []);
                        if (msg.corrections?.length) {
                            setCorrectionCards((previous) => [...previous, ...msg.corrections].slice(-20));
                        }
                        for (const item of saved) {
                            addSessionWord(item, 'conversation_auto');
                        }
                        if (saved.length > 0 || msg.recordedErrorsCount > 0 || msg.completedCurriculumLesson) {
                            const label = msg.completedCurriculumLesson
                                ? 'Curriculum lesson completed'
                                : saved.length > 0
                                    ? `Saved "${saved[0].wordOrPhrase}" to SRS`
                                    : `Logged ${msg.recordedErrorsCount} pattern note`;
                            setRecentMemoryToast(label);
                            setTimeout(() => setRecentMemoryToast(null), 4000);
                            bumpMemoryVersion();
                        }
                        break;
                    }
                    case 'error':
                        setCaptions((prev) => [
                            ...prev.slice(-39),
                            {
                                id: `err-${Date.now()}`,
                                speaker: 'tutor',
                                text: msg.message || 'Connection notice',
                                koreanText: msg.message || 'Connection notice',
                                englishTranslation: '',
                                isFinal: true,
                                timestamp: new Date().toISOString(),
                            },
                        ]);
                        resolve(false);
                        break;
                }
            };
            ws.onerror = () => {
                setIsConnected(false);
                setLiveMode('disconnected');
                resolve(false);
            };
            ws.onclose = () => {
                setIsConnected(false);
                setLiveMode('disconnected');
                setIsMicActive(false);
                resolve(false);
            };
        });
    }, [activeLessonId, addSessionWord, appendOrUpdateCaption, attachAudioToLatestTutorCaption, bumpMemoryVersion, liveMode, playbackRate, screenContext]);
    const disconnectLiveSession = useCallback(() => {
        assistantTurnActiveRef.current = false;
        audioRef.current?.stopMicCapture();
        setIsMicActive(false);
        setIsTutorSpeaking(false);
        if (wsRef.current) {
            if (wsRef.current.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({ type: 'stop' }));
            }
            wsRef.current.close();
            wsRef.current = null;
        }
        setIsConnected(false);
        setLiveMode('disconnected');
    }, []);
    const endVoiceSession = useCallback(() => {
        disconnectLiveSession();
        if (captions.length > 0) {
            try {
                const key = 'mumblebee.conversationHistory.v1';
                const history = JSON.parse(localStorage.getItem(key) || '[]');
                history.unshift({
                    id: sessionIdRef.current,
                    targetLanguage,
                    endedAt: new Date().toISOString(),
                    captions: captions.filter((turn) => turn.isFinal).map(({ speaker, targetText, text, supportTranslation, englishTranslation }) => ({
                        speaker,
                        text: targetText || text || '',
                        translation: supportTranslation || englishTranslation || '',
                    })),
                });
                localStorage.setItem(key, JSON.stringify(history.slice(0, 30)));
            } catch {
                // Keep the live session usable if browser storage is unavailable.
            }
        }
        if (sessionWords.length > 0 || captions.length > 0) {
            setShowSessionSummary(true);
        }
    }, [captions, disconnectLiveSession, sessionWords.length, targetLanguage]);
    const startMic = useCallback(async () => {
        const voiceAvailable = await connectLiveSession();
        if (!voiceAvailable)
            return;
        if (!audioRef.current) {
            audioRef.current = new LiveAudioEngine();
        }
        await audioRef.current.startMicCapture((b64) => {
            if (!assistantTurnActiveRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({ type: 'audio', data: b64 }));
            }
        });
        setIsMicActive(true);
    }, [connectLiveSession]);
    const stopMic = useCallback(() => {
        audioRef.current?.stopMicCapture();
        setIsMicActive(false);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'audio_end' }));
        }
    }, []);
    const toggleMic = useCallback(async () => {
        if (isMicActive) {
            stopMic();
        }
        else {
            await startMic();
        }
    }, [isMicActive, startMic, stopMic]);
    const sendTextPrompt = useCallback(async (text, modality = 'text') => {
        const clean = text.trim();
        if (!clean)
            return;
        if (wsRef.current?.readyState === WebSocket.OPEN && liveMode === 'gemini-live') {
            wsRef.current.send(JSON.stringify({ type: 'text', text: clean, modality }));
            return;
        }
        // Fallback to REST text chat if live WebSocket isn't active
        const userTurnId = `local-u-${Date.now()}`;
        appendOrUpdateCaption('user', clean, true, userTurnId);
        try {
            const res = await api.tutorTextChat({
                sessionId: sessionIdRef.current,
                message: clean,
                lessonId: activeLessonId || undefined,
                screenContext,
            });
            appendOrUpdateCaption(
                'tutor',
                res.targetText || res.koreanText || res.reply,
                true,
                `local-t-${Date.now()}`,
                res.supportTranslation || res.englishTranslation || ''
            );
            if (res.completedCurriculumLesson) {
                setRecentMemoryToast('Curriculum lesson completed');
                window.setTimeout(() => setRecentMemoryToast(null), 4000);
            }
            bumpMemoryVersion();
        }
        catch (err) {
            appendOrUpdateCaption('tutor', err.message, true, `local-e-${Date.now()}`);
        }
    }, [activeLessonId, appendOrUpdateCaption, bumpMemoryVersion, liveMode, screenContext]);
    const sendVideoFrameBase64 = useCallback((base64Jpeg) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'video', data: base64Jpeg, mimeType: 'image/jpeg' }));
        }
    }, []);
    const openShadowCoach = useCallback((phrase) => {
        setShadowPhrase(phrase);
        setActiveTab('shadow');
        setIsOpen(true);
    }, []);
    // Global keyboard shortcut: Ctrl+M toggles Tutor mic & opens chat
    useEffect(() => {
        const onKeyDown = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
                e.preventDefault();
                if (window.location.pathname !== '/tutor') {
                    window.location.assign('/tutor');
                    return;
                }
                setIsOpen(true);
                void toggleMic();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [toggleMic]);
    return (<TutorContext.Provider value={{
            isOpen,
            setIsOpen,
            activeTab,
            setActiveTab,
            isConnected,
            liveMode,
            isMicActive,
            isTutorSpeaking,
            playbackRate,
            setPlaybackRate,
            captions,
            correctionCards,
            dueWordsInjected,
            recentMemoryToast,
            memoryVersion,
            bumpMemoryVersion,
            screenContext,
            setScreenContext,
            activeLessonId,
            setActiveLessonId,
            targetLanguage,
            setTargetLanguage,
            nativeLanguage,
            setNativeLanguage,
            focusTrack,
            setFocusTrack,
            tutorName,
            setTutorName,
            tutorPersonality,
            setTutorPersonality,
            correctionPreference,
            setCorrectionPreference,
            shadowPhrase,
            openShadowCoach,
            connectLiveSession,
            disconnectLiveSession,
            endVoiceSession,
            clearSession,
            sessionId: sessionIdRef.current,
            sessionWords,
            addSessionWord,
            isWordInSession,
            showSessionSummary,
            setShowSessionSummary,
            requestedTab,
            setRequestedTab,
            startMic,
            stopMic,
            toggleMic,
            sendTextPrompt,
            sendVideoFrameBase64,
            triggerBargeIn,
        }}>
      {children}
    </TutorContext.Provider>);
}
