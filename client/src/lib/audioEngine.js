import { api } from './api';
export function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}
export function base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
}
/**
 * Plays speech via Gemini 3.8 Flash TTS WAV endpoint (with playbackRate 1.0 or 0.75),
 * or falls back cleanly to browser Web Speech API when GEMINI_API_KEY is unconfigured.
 */
export async function speakPhrase(text, opts = {}) {
    const rate = opts.rate ?? 1.0;
    // Play pre-fetched base64 audio or data URL if provided
    if (opts.audioBase64 || (opts.audioUrl && opts.audioUrl.startsWith('data:'))) {
        try {
            const b64 = opts.audioBase64 || opts.audioUrl.split(',')[1];
            if (b64) {
                const buf = base64ToArrayBuffer(b64);
                const ctx = new AudioContext();
                const decoded = await ctx.decodeAudioData(buf);
                const src = ctx.createBufferSource();
                src.buffer = decoded;
                src.playbackRate.value = rate;
                src.connect(ctx.destination);
                src.start();
                src.onended = () => {
                    void ctx.close();
                };
                return;
            }
        }
        catch {
            // Fall through to TTS / Web Speech
        }
    }
    // Replay captured 24kHz PCM chunks directly if available from Live turn
    if (opts.pcmChunksBase64 && opts.pcmChunksBase64.length > 0) {
        const buffers = opts.pcmChunksBase64.map((b) => new Int16Array(base64ToArrayBuffer(b)));
        const totalLen = buffers.reduce((sum, arr) => sum + arr.length, 0);
        if (totalLen > 0) {
            const ctx = new AudioContext();
            const audioBuf = ctx.createBuffer(1, totalLen, 24000);
            const channel = audioBuf.getChannelData(0);
            let offset = 0;
            for (const arr of buffers) {
                for (let i = 0; i < arr.length; i++) {
                    channel[offset++] = arr[i] / 32768;
                }
            }
            const src = ctx.createBufferSource();
            src.buffer = audioBuf;
            src.playbackRate.value = rate;
            src.connect(ctx.destination);
            src.start();
            src.onended = () => {
                void ctx.close();
            };
            return;
        }
    }
    try {
        const ttsRes = await api.tts(text, undefined, opts.targetLanguage);
        const buf = base64ToArrayBuffer(ttsRes.audioBase64);
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(buf);
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.playbackRate.value = rate;
        src.connect(ctx.destination);
        src.start();
        src.onended = () => {
            void ctx.close();
        };
        return;
    }
    catch {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(text);
            utter.lang = opts.lang || 'ko-KR';
            utter.rate = rate;
            window.speechSynthesis.speak(utter);
        }
    }
}
/**
 * Manages bidirectional Web Audio AudioWorklets:
 * - Capture: 16kHz mono PCM16 mic stream + RMS energy level
 * - Playback: 24kHz mono PCM16 ring buffer with instant flush (barge-in)
 */
export class LiveAudioEngine {
    captureCtx = null;
    playbackCtx = null;
    captureNode = null;
    playbackNode = null;
    micStream = null;
    isCapturing = false;
    async initPlayback() {
        if (!this.playbackCtx) {
            this.playbackCtx = new AudioContext();
            await this.playbackCtx.audioWorklet.addModule('/worklets/pcm-playback-processor.js');
            this.playbackNode = new AudioWorkletNode(this.playbackCtx, 'pcm-playback-processor');
            this.playbackNode.connect(this.playbackCtx.destination);
        }
        if (this.playbackCtx.state === 'suspended') {
            await this.playbackCtx.resume();
        }
    }
    enqueuePcm24k(base64Pcm) {
        if (!this.playbackNode)
            return;
        const buffer = base64ToArrayBuffer(base64Pcm);
        this.playbackNode.port.postMessage({ type: 'enqueue', pcm16: buffer }, [buffer]);
    }
    flushPlayback() {
        if (!this.playbackNode)
            return;
        this.playbackNode.port.postMessage({ type: 'flush' });
    }
    setPlaybackRate(rate) {
        if (!this.playbackNode)
            return;
        this.playbackNode.port.postMessage({ type: 'setRate', rate });
    }
    async startMicCapture(onAudioChunk) {
        if (this.isCapturing)
            return;
        await this.initPlayback();
        this.micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
                channelCount: 1,
            },
        });
        this.captureCtx = new AudioContext();
        await this.captureCtx.audioWorklet.addModule('/worklets/pcm-capture-processor.js');
        const source = this.captureCtx.createMediaStreamSource(this.micStream);
        this.captureNode = new AudioWorkletNode(this.captureCtx, 'pcm-capture-processor');
        this.captureNode.port.onmessage = (event) => {
            if (event.data?.type === 'audio' && event.data.pcm16) {
                const b64 = arrayBufferToBase64(event.data.pcm16);
                onAudioChunk(b64, Number(event.data.rms || 0));
            }
        };
        source.connect(this.captureNode);
        this.isCapturing = true;
    }
    stopMicCapture() {
        this.isCapturing = false;
        if (this.captureNode) {
            this.captureNode.port.postMessage({ active: false });
            this.captureNode.disconnect();
            this.captureNode = null;
        }
        if (this.micStream) {
            this.micStream.getTracks().forEach((t) => t.stop());
            this.micStream = null;
        }
        if (this.captureCtx) {
            void this.captureCtx.close();
            this.captureCtx = null;
        }
    }
    async destroy() {
        this.stopMicCapture();
        if (this.playbackNode) {
            this.playbackNode.disconnect();
            this.playbackNode = null;
        }
        if (this.playbackCtx) {
            await this.playbackCtx.close();
            this.playbackCtx = null;
        }
    }
}
