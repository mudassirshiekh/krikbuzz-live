import { MessagesSquare, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

export default function Chat({ messages, token, userId, onSignIn }) {
  const [text, setText] = useState('');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const list = useRef(null);

  useEffect(() => {
    list.current.scrollTop = list.current.scrollHeight;
  }, [messages]);

  const send = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api('/matches/demo/chat', { method: 'POST', token, body: { text } });
      if (res.httpStatus === 202) setNotice({ tone: 'text-gold', text: res.message });
      setText('');
    } catch (error) {
      setNotice({ tone: 'text-danger', text: error.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2 className="card-title mb-2">Fan chat</h2>
      <ul ref={list} aria-live="polite" className="h-56 space-y-2 overflow-y-auto pr-1">
        {!messages.length && (
          <li className="grid h-full place-items-center text-center text-sm text-muted">
            <span>
              <MessagesSquare className="mx-auto mb-2 size-7 text-line" />
              Quiet in the stands. Start the conversation.
            </span>
          </li>
        )}
        {messages.map((m) => (
          <li key={m.id} className={`rounded-xl px-3 py-1.5 text-sm ${m.userId === userId ? 'bg-electric/20' : 'bg-night'}`}>
            <span className="block text-xs font-semibold text-muted">{m.name}</span>
            <span className="break-words">{m.text}</span>
          </li>
        ))}
      </ul>
      {token ? (
        <form onSubmit={send} className="mt-3 flex gap-2">
          <label htmlFor="chat-input" className="sr-only">Chat message</label>
          <input
            id="chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={280}
            placeholder="Cheer your team…"
            className="field"
          />
          <button className="btn-primary" disabled={busy || !text.trim()} aria-label="Send message">
            <Send className="size-4" />
          </button>
        </form>
      ) : (
        <button className="btn-ghost mt-3 w-full" onClick={onSignIn}>Sign in to chat</button>
      )}
      <p role="status" className={`mt-2 text-sm ${notice?.tone ?? ''}`}>{notice?.text}</p>
    </section>
  );
}
