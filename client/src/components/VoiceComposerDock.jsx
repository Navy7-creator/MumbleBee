import React, { useRef } from 'react';
import { Camera, Hand, Mic, MicOff, Pause, PhoneOff, Send, Waves } from 'lucide-react';

export function VoiceComposerDock({
  inputText,
  onInputChange,
  onSubmit,
  isMicActive,
  isTutorSpeaking,
  isConnected,
  liveMode,
  captionsCount,
  sessionWordsCount,
  onToggleMic,
  onStartMic,
  onStopMic,
  onOpenCamera,
  onBargeIn,
  onEndSession,
}) {
  const pttHeldRef = useRef(false);
  const voiceUnavailable = liveMode === 'text-only';

  const handlePttStart = async (event) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pttHeldRef.current = true;
    await onStartMic();
    if (!pttHeldRef.current) onStopMic();
  };

  const handlePttStop = () => {
    pttHeldRef.current = false;
    onStopMic();
  };

  return (
    <div className="shrink-0 border-t border-stone-200/70 bg-[#FAF6EE] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-4">
      <div className="mx-auto max-w-4xl rounded-2xl border border-stone-900/[0.08] bg-white p-2.5 shadow-[0_8px_30px_rgba(40,32,20,0.08)] sm:p-3">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
          <div className="flex min-w-0 items-center justify-start">
            <button
              type="button"
              disabled={voiceUnavailable}
              onPointerDown={(event) => void handlePttStart(event)}
              onPointerUp={handlePttStop}
              onPointerCancel={handlePttStop}
              onContextMenu={(event) => event.preventDefault()}
              className="inline-flex min-h-11 shrink-0 touch-none items-center justify-center gap-1.5 rounded-xl border border-stone-900/10 bg-[#FFFDF8] px-3 text-xs font-semibold text-stone-700 transition hover:bg-amber-50 active:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
              title="Press and hold to talk"
            >
              <Hand className="h-4 w-4" />
              <span className="hidden sm:inline">Hold to talk</span>
              <span className="sm:hidden">PTT</span>
            </button>
          </div>

          <button
            type="button"
            disabled={voiceUnavailable}
            onClick={() => void onToggleMic()}
            aria-pressed={isMicActive}
            className={`relative inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              isMicActive
                ? 'bg-amber-400 text-stone-950'
                : 'bg-stone-900 text-white hover:bg-stone-800'
            }`}
            title={voiceUnavailable ? 'Voice is unavailable right now' : 'Toggle hands-free voice'}
          >
            {isMicActive && <span className="animate-pulse-ring absolute inset-0 rounded-xl bg-amber-300" />}
            {isMicActive ? <MicOff className="relative h-4 w-4" /> : <Mic className="relative h-4 w-4" />}
            <span className="relative hidden sm:inline">{isMicActive ? 'Listening' : 'Hands-free'}</span>
          </button>

          <div className="flex shrink-0 items-center justify-end gap-1">
            <div className="hidden min-w-0 items-center gap-1.5 text-xs text-stone-500 lg:flex" aria-live="polite">
              {isMicActive && <Waves className="h-4 w-4 animate-pulse text-amber-600" />}
              <span className="truncate">
                {isMicActive ? 'Listening' : isTutorSpeaking ? 'Tutor is speaking' : isConnected ? 'Voice connected' : 'Ready'}
              </span>
            </div>
            {isTutorSpeaking && (
              <button
                type="button"
                onClick={onBargeIn}
                className="rounded-xl p-2.5 text-stone-500 hover:bg-rose-50 hover:text-rose-700"
                aria-label="Interrupt tutor"
                title="Interrupt tutor"
              >
                <Pause className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCamera}
              className="rounded-xl p-2.5 text-stone-500 hover:bg-amber-50 hover:text-amber-800"
              aria-label="Open camera tools"
              title="Camera tools"
            >
              <Camera className="h-4 w-4" />
            </button>
            {(isConnected || captionsCount > 0 || sessionWordsCount > 0) && (
              <button
                type="button"
                onClick={onEndSession}
                className="rounded-xl p-2.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                aria-label="End voice session"
                title="End voice session"
              >
                <PhoneOff className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <form onSubmit={onSubmit} className="mt-2 flex items-center gap-2">
          <input
            type="text"
            value={inputText}
            onChange={onInputChange}
            placeholder="Ask or type..."
            aria-label="Message your tutor"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-stone-900/[0.08] bg-[#FFFDF8] px-3.5 text-sm text-stone-900 outline-none placeholder:text-stone-400 focus:border-amber-400 focus:bg-white"
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-stone-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
