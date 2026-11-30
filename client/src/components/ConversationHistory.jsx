import React, { useEffect, useState } from 'react';

const HISTORY_KEY = 'mumblebee.conversationHistory.v1';

export function ConversationHistory() {
  const [sessions, setSessions] = useState([]);

  useEffect(() => {
    try {
      setSessions(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'));
    } catch {
      setSessions([]);
    }
  }, []);

  if (sessions.length === 0) {
    return (
      <section className="rounded-3xl border border-orange-100 bg-white p-5">
        <h2 className="text-lg font-bold">Conversation history</h2>
        <p className="mt-1 text-sm text-stone-600">Completed voice and text chats will appear here on this device.</p>
      </section>
    );
  }

  return (
    <section className="rounded-3xl border border-orange-100 bg-white p-5">
      <h2 className="text-lg font-bold">Conversation history</h2>
      <div className="mt-4 space-y-3">
        {sessions.map((session) => (
          <details key={session.id} className="rounded-2xl border border-orange-100 bg-[#fffaf0] p-4">
            <summary className="cursor-pointer text-sm font-bold">
              {session.targetLanguage} · {new Date(session.endedAt).toLocaleString()} · {session.captions.length} turns
            </summary>
            <div className="mt-3 space-y-2">
              {session.captions.map((turn, index) => (
                <div key={`${session.id}-${index}`} className={`rounded-xl p-3 text-sm ${turn.speaker === 'user' ? 'bg-white' : 'bg-amber-50'}`}>
                  <p className="font-medium">{turn.text}</p>
                  {turn.translation && <p className="mt-1 text-xs text-stone-500">{turn.translation}</p>}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
