import { Modality } from '@google/genai';
import { v4 as uuidv4 } from 'uuid';
import { WebSocket } from 'ws';
import { z } from 'zod';
import { config } from '../config.js';
import { getLanguageConfig } from '../config/languages.js';
import { buildTutorSystemInstruction } from '../prompts/tutorPrompt.js';
import { processTurnMemoryAsync } from '../services/extractor.js';
import { createInterestCurriculum, CURRICULUM_TOOL } from '../services/curriculumGenerator.js';
import { getGeminiBetaClient, isGeminiConfigured } from '../services/geminiClient.js';
import { isGeminiRateLimited } from '../services/geminiFallback.js';
import { getTranscriptPronunciationGuide, translateTranscriptText } from '../services/translator.js';
import { getProfileWithTutorPreferences } from '../services/supabaseTutorPreferences.js';
function safeSend(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
    }
}
export function attachTutorWebSocket(wss, store, sessionMemory) {
    wss.on('connection', (ws, _req) => {
        let sessionId = uuidv4();
        let userId = config.defaultUserId;
        let lessonId = null;
        let liveSession = null;
        let isClosing = false;
        let currentTurnId = uuidv4();
        let userBuffer = '';
        let tutorBuffer = '';
        let activeTargetLanguage = 'Korean';
        let activeNativeLanguage = 'English';
        let lastModality = 'voice';
        let turnCount = 0;
        let totalExtractedCount = 0;
        // Non-blocking bilingual translation state per speaker in current turn
        const translationState = {
            user: { inFlight: false, pendingText: null, lastEnglish: '', seq: 0 },
            tutor: { inFlight: false, pendingText: null, lastEnglish: '', seq: 0 },
        };
        const joinChunk = (existing, incoming) => {
            if (!existing)
                return incoming;
            if (!incoming)
                return existing;
            if (/^\s/.test(incoming) || /\s$/.test(existing) || /^[.,!?;:]/.test(incoming)) {
                return `${existing}${incoming}`;
            }
            return `${existing} ${incoming}`;
        };
        const schedulePairedTranslation = (turnId, speaker, koreanText, isFinal) => {
            const clean = koreanText.trim();
            if (!clean)
                return;
            const st = translationState[speaker];
            st.seq += 1;
            const mySeq = st.seq;
            if (st.inFlight) {
                st.pendingText = clean;
                return;
            }
            st.inFlight = true;
            void (async () => {
                try {
                    const englishTranslation = await translateTranscriptText(clean, activeTargetLanguage, activeNativeLanguage);
                    const pronunciationGuide = isFinal
                        ? await getTranscriptPronunciationGuide(clean, activeTargetLanguage)
                        : '';
                    if (isClosing)
                        return;
                    if (englishTranslation) {
                        st.lastEnglish = englishTranslation;
                    }
                    if (mySeq === st.seq || isFinal) {
                        safeSend(ws, {
                            type: 'transcript',
                            id: `${turnId}-${speaker}`,
                            speaker,
                            text: clean,
                            targetText: clean,
                            koreanText: clean,
                            englishText: englishTranslation || st.lastEnglish || '',
                            englishTranslation: englishTranslation || st.lastEnglish,
                            pronunciationGuide,
                            isFinal,
                            turnId,
                        });
                    }
                }
                finally {
                    st.inFlight = false;
                    const nextText = st.pendingText;
                    st.pendingText = null;
                    if (nextText && nextText !== clean && !isClosing) {
                        schedulePairedTranslation(turnId, speaker, nextText, isFinal);
                    }
                }
            })();
        };
        const emitTranscriptChunk = (turnId, speaker, koreanText, isFinal) => {
            const clean = koreanText.trim();
            if (!clean)
                return;
            safeSend(ws, {
                type: 'transcript',
                id: `${turnId}-${speaker}`,
                speaker,
                text: clean,
                targetText: clean,
                koreanText: clean,
                englishText: translationState[speaker].lastEnglish,
                englishTranslation: translationState[speaker].lastEnglish,
                pronunciationGuide: '',
                isFinal,
                turnId,
            });
            schedulePairedTranslation(turnId, speaker, clean, isFinal);
        };
        const flushTurnToMemory = async () => {
            const userText = userBuffer.trim();
            const tutorText = tutorBuffer.trim();
            const finishedTurnId = currentTurnId;
            const finalTutorEn = translationState.tutor.lastEnglish;
            userBuffer = '';
            tutorBuffer = '';
            translationState.user = { inFlight: false, pendingText: null, lastEnglish: '', seq: 0 };
            translationState.tutor = { inFlight: false, pendingText: null, lastEnglish: '', seq: 0 };
            currentTurnId = uuidv4();
            safeSend(ws, { type: 'turn_complete', turnId: finishedTurnId });
            if (!userText && !tutorText) {
                return;
            }
            if (tutorText) {
                const pronunciationGuide = await getTranscriptPronunciationGuide(tutorText, activeTargetLanguage);
                safeSend(ws, {
                    type: 'transcript',
                    id: `${finishedTurnId}-tutor`,
                    speaker: 'tutor',
                    text: tutorText,
                    targetText: tutorText,
                    koreanText: tutorText,
                    englishText: finalTutorEn,
                    englishTranslation: finalTutorEn,
                    pronunciationGuide,
                    isFinal: true,
                    turnId: finishedTurnId,
                });
                if (!finalTutorEn) {
                    void translateTranscriptText(tutorText, activeTargetLanguage, activeNativeLanguage).then((en) => {
                        if (en && !isClosing) {
                            safeSend(ws, {
                                type: 'transcript',
                                id: `${finishedTurnId}-tutor`,
                                speaker: 'tutor',
                                text: tutorText,
                                targetText: tutorText,
                                koreanText: tutorText,
                                englishText: en,
                                englishTranslation: en,
                                pronunciationGuide,
                                isFinal: true,
                                turnId: finishedTurnId,
                            });
                        }
                    });
                }
            }
            turnCount += 1;
            const now = new Date().toISOString();
            if (userText) {
                sessionMemory.appendTurn(sessionId, userId, {
                    role: 'user',
                    text: userText,
                    targetText: userText,
                    englishText: '',
                    id: `${finishedTurnId}-user`,
                    turnId: finishedTurnId,
                    isFinal: true,
                    timestamp: now,
                    modality: lastModality,
                });
            }
            if (tutorText) {
                sessionMemory.appendTurn(sessionId, userId, {
                    role: 'tutor',
                    text: tutorText,
                    targetText: tutorText,
                    englishText: finalTutorEn,
                    id: `${finishedTurnId}-tutor`,
                    turnId: finishedTurnId,
                    isFinal: true,
                    timestamp: now,
                    modality: lastModality,
                });
            }
            // Asynchronous Tier 2 background extraction worker (non-blocking)
            void (async () => {
                try {
                    const [profile, activeCurriculum] = await Promise.all([
                        getProfileWithTutorPreferences(store, userId),
                        store.getActiveCurriculum(userId, activeTargetLanguage),
                    ]);
                    const summary = await processTurnMemoryAsync(store, {
                        userId,
                        sessionId,
                        userTranscript: userText,
                        tutorTranscript: tutorText,
                        modality: lastModality,
                        profile,
                        activeCurriculum,
                        activeCurriculumLesson: activeCurriculum?.lessons?.find((lesson) => lesson.status === 'ongoing'),
                    });
                    if (summary.savedVocabulary.length > 0 || summary.recordedErrorsCount > 0 || summary.completedCurriculumLesson) {
                        totalExtractedCount += summary.savedVocabulary.length;
                        safeSend(ws, {
                            type: 'memory_extracted',
                            savedVocabulary: summary.savedVocabulary,
                            recordedErrorsCount: summary.recordedErrorsCount,
                            corrections: summary.corrections,
                            completedCurriculumLesson: summary.completedCurriculumLesson,
                        });
                    }
                }
                catch (err) {
                    console.warn('[ws/tutor] Background extraction failed:', err.message);
                }
            })();
        };
        const connectToGeminiLive = async (startMsg) => {
            userId = startMsg.userId || config.defaultUserId;
            lessonId = startMsg.lessonId || null;
            if (startMsg.resumeSessionId) {
                sessionId = startMsg.resumeSessionId;
            }
            const profile = await getProfileWithTutorPreferences(store, userId);
            activeTargetLanguage = profile.targetLanguage || 'Korean';
            activeNativeLanguage = profile.nativeLanguage || 'English';
            const langCfg = getLanguageConfig(profile.targetLanguage);
            await store.ensureStarterCurriculum(userId, activeTargetLanguage);
            const [dueVocab, activeLesson, knownVocabulary, grammarProgress, initialCurriculum] = await Promise.all([
                store.getDueVocabularyForReinforcement(userId, 3, profile.targetLanguage),
                lessonId ? store.getLesson(lessonId) : Promise.resolve(null),
                store.listVocabulary(userId, { status: 'known', targetLanguage: profile.targetLanguage }),
                store.listGrammarProgress(userId, profile.targetLanguage),
                store.getActiveCurriculum(userId, profile.targetLanguage),
            ]);
            let activeCurriculum = initialCurriculum;
            const dueWordsSummary = dueVocab.map((v) => ({
                id: v.id,
                wordOrPhrase: v.wordOrPhrase,
                nativeTranslation: v.nativeTranslation,
                sourceType: v.sourceType,
            }));
            if (!isGeminiConfigured()) {
                safeSend(ws, {
                    type: 'session_ready',
                    sessionId,
                    mode: 'unconfigured',
                    model: config.models.live,
                    dueWords: dueWordsSummary,
                    message: 'GEMINI_API_KEY is not configured in .env. Set GEMINI_API_KEY on the server to stream real-time Gemini 3.8 Live voice & vision.',
                });
                return;
            }
            const ai = getGeminiBetaClient();
            if (!ai)
                return;
            const systemInstruction = buildTutorSystemInstruction({
                profile,
                dueVocabulary: dueVocab,
                knownVocabulary,
                grammarProgress,
                activeCurriculum,
                activeLesson,
                screenContext: startMsg.screenContext,
            });
            const [previousTurns, resumeHandle] = await Promise.all([
                sessionMemory.getTurnsAsync(sessionId, userId),
                sessionMemory.getResumptionHandleAsync(sessionId, userId),
            ]);
            try {
                liveSession = await ai.live.connect({
                    model: config.models.live,
                    config: {
                        responseModalities: [Modality.AUDIO],
                        systemInstruction: { parts: [{ text: systemInstruction }] },
                        tools: [CURRICULUM_TOOL],
                        speechConfig: {
                            languageCode: langCfg.bcp47.split('-')[0],
                            voiceConfig: {
                                prebuiltVoiceConfig: { voiceName: langCfg.voiceName },
                            },
                        },
                        inputAudioTranscription: { languageCodes: [langCfg.bcp47] },
                        outputAudioTranscription: { languageCodes: [langCfg.bcp47] },
                        contextWindowCompression: { slidingWindow: {} },
                        sessionResumption: resumeHandle ? { handle: resumeHandle } : {},
                    },
                    callbacks: {
                        onopen: () => {
                            safeSend(ws, {
                                type: 'session_ready',
                                sessionId,
                                mode: 'gemini-live',
                                model: config.models.live,
                                dueWords: dueWordsSummary,
                                previousTurns: previousTurns.slice(-40).map((turn) => ({
                                    id: turn.id || `${turn.turnId || uuidv4()}-${turn.role === 'model' ? 'tutor' : turn.role}`,
                                    speaker: turn.role === 'model' ? 'tutor' : turn.role,
                                    targetText: turn.targetText || turn.text || '',
                                    englishText: turn.englishText || '',
                                    isFinal: true,
                                    turnId: turn.turnId || null,
                                })),
                            });
                        },
                        onmessage: (msg) => {
                            if (isClosing)
                                return;
                            if (msg.toolCall?.functionCalls?.length) {
                                void (async () => {
                                    const functionCalls = msg.toolCall.functionCalls || [];
                                    const call = functionCalls[0];
                                    if (functionCalls.length > 1) {
                                        throw new Error('Only one curriculum action can run per Tutor turn.');
                                    }
                                    if (call.name !== 'create_interest_curriculum') {
                                        throw new Error(`Unsupported Tutor tool: ${call.name || 'unknown'}`);
                                    }
                                    const args = z.object({ interest: z.string().trim().min(2).max(160) }).parse(call.args || {});
                                    activeCurriculum = await createInterestCurriculum(store, ai, userId, profile, args.interest);
                                    const updatedInstruction = buildTutorSystemInstruction({
                                        profile,
                                        dueVocabulary: dueVocab,
                                        knownVocabulary,
                                        grammarProgress,
                                        activeCurriculum,
                                        activeLesson,
                                        screenContext: startMsg.screenContext,
                                    });
                                    liveSession?.sendContextUpdate({
                                        systemInstruction: { parts: [{ text: updatedInstruction }] },
                                    });
                                    liveSession?.sendToolResponse({
                                        functionResponses: [{
                                            id: call.id,
                                            name: call.name,
                                            response: {
                                                output: {
                                                    curriculumId: activeCurriculum.id,
                                                    title: activeCurriculum.title,
                                                    interest: activeCurriculum.interest,
                                                },
                                            },
                                        }],
                                    });
                                })().catch((error) => {
                                    safeSend(ws, { type: 'error', code: 'CURRICULUM_TOOL_ERROR', message: error.message });
                                    if (msg.toolCall?.functionCalls?.[0]) {
                                        liveSession?.sendToolResponse({
                                            functionResponses: [{
                                                id: msg.toolCall.functionCalls[0].id,
                                                name: msg.toolCall.functionCalls[0].name,
                                                response: { error: error.message },
                                            }],
                                        });
                                    }
                                });
                            }
                            if (msg.sessionResumptionUpdate?.resumable && msg.sessionResumptionUpdate.newHandle) {
                                sessionMemory.setResumptionHandle(sessionId, userId, msg.sessionResumptionUpdate.newHandle);
                            }
                            if (msg.goAway) {
                                safeSend(ws, {
                                    type: 'go_away',
                                    timeLeft: msg.goAway.timeLeft || '',
                                });
                            }
                            const content = msg.serverContent;
                            if (!content)
                                return;
                            if (content.interrupted) {
                                safeSend(ws, { type: 'interrupted' });
                                tutorBuffer = '';
                                translationState.tutor = { inFlight: false, pendingText: null, lastEnglish: '', seq: 0 };
                            }
                            if (content.interimInputTranscription?.text) {
                                emitTranscriptChunk(currentTurnId, 'user', content.interimInputTranscription.text, false);
                            }
                            if (content.inputTranscription?.text) {
                                userBuffer = joinChunk(userBuffer, content.inputTranscription.text);
                                emitTranscriptChunk(currentTurnId, 'user', userBuffer, true);
                            }
                            if (content.modelTurn?.parts) {
                                for (const part of content.modelTurn.parts) {
                                    if (part.inlineData?.data) {
                                        safeSend(ws, {
                                            type: 'audio',
                                            data: part.inlineData.data,
                                            mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                                        });
                                    }
                                }
                            }
                            if (content.outputTranscription?.text) {
                                tutorBuffer = joinChunk(tutorBuffer, content.outputTranscription.text);
                                emitTranscriptChunk(currentTurnId, 'tutor', tutorBuffer, false);
                            }
                            if (content.turnComplete) {
                                void flushTurnToMemory();
                            }
                        },
                        onerror: (err) => {
                            if (isGeminiRateLimited(err)) {
                                liveSession = null;
                                safeSend(ws, {
                                    type: 'session_ready',
                                    sessionId,
                                    mode: 'text-only',
                                    model: config.models.text,
                                    dueWords: dueWordsSummary,
                                    message: 'Voice has had a full day. Your learning progress is safe—keep going here in text, and come back for voice later.',
                                });
                                return;
                            }
                            safeSend(ws, {
                                type: 'error',
                                code: 'LIVE_API_ERROR',
                                message: err?.message || 'Gemini Live connection error',
                            });
                        },
                        onclose: () => {
                            if (!isClosing) {
                                safeSend(ws, {
                                    type: 'session_closed',
                                    sessionId,
                                });
                            }
                        },
                    },
                });
            }
            catch (error) {
                if (!isGeminiRateLimited(error))
                    throw error;
                safeSend(ws, {
                    type: 'session_ready',
                    sessionId,
                    mode: 'text-only',
                    model: config.models.text,
                    dueWords: dueWordsSummary,
                    message: 'Voice has had a full day. Your learning progress is safe—keep going here in text, and come back for voice later.',
                });
                return;
            }
            if (previousTurns.length > 0 && liveSession) {
                liveSession.sendClientContent({
                    turns: previousTurns.slice(-6).map((t) => ({
                        role: t.role === 'user' ? 'user' : 'model',
                        parts: [{ text: t.text }],
                    })),
                    turnComplete: false,
                });
            }
        };
        ws.on('message', async (raw) => {
            let msg;
            try {
                msg = JSON.parse(raw.toString());
            }
            catch {
                safeSend(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid JSON frame' });
                return;
            }
            try {
                switch (msg.type) {
                    case 'start': {
                        await connectToGeminiLive(msg);
                        break;
                    }
                    case 'audio': {
                        lastModality = 'voice';
                        if (liveSession) {
                            liveSession.sendRealtimeInput({
                                audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
                            });
                        }
                        break;
                    }
                    case 'audio_end': {
                        if (liveSession) {
                            liveSession.sendRealtimeInput({ audioStreamEnd: true });
                        }
                        break;
                    }
                    case 'video': {
                        lastModality = 'vision';
                        if (liveSession) {
                            liveSession.sendRealtimeInput({
                                video: { data: msg.data, mimeType: msg.mimeType || 'image/jpeg' },
                            });
                        }
                        break;
                    }
                    case 'text': {
                        lastModality = msg.modality || 'text';
                        userBuffer = msg.text;
                        emitTranscriptChunk(currentTurnId, 'user', msg.text, true);
                        if (liveSession) {
                            liveSession.sendRealtimeInput({ text: msg.text });
                        }
                        else {
                            safeSend(ws, {
                                type: 'error',
                                code: 'LIVE_UNAVAILABLE',
                                message: isGeminiConfigured()
                                    ? 'Live session not started yet.'
                                    : 'GEMINI_API_KEY is missing. Use REST endpoints or set GEMINI_API_KEY in .env for live voice/vision.',
                            });
                        }
                        break;
                    }
                    case 'barge_in': {
                        safeSend(ws, { type: 'interrupted' });
                        break;
                    }
                    case 'stop': {
                        isClosing = true;
                        liveSession?.close();
                        liveSession = null;
                        break;
                    }
                }
            }
            catch (err) {
                safeSend(ws, {
                    type: 'error',
                    code: 'RELAY_EXCEPTION',
                    message: err.message,
                });
            }
        });
        ws.on('close', () => {
            isClosing = true;
            try {
                liveSession?.close();
            }
            catch {
                // ignore close errors
            }
            liveSession = null;
            if (turnCount > 0) {
                void store.logSession(userId, lessonId, lastModality, turnCount, totalExtractedCount);
            }
        });
    });
}
