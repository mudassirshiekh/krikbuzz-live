import { BadgeCheck, Mic, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.js';
import AiStatus from './AiStatus.jsx';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'How many wickets have fallen?',
  'Who has hit the most sixes?',
  'What is the required run rate?',
];
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

export default function Ask({ ai, history, setHistory }) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);

  const ask = async (text) => {
    if (text.trim().length < 2 || busy) return;
    setBusy(true);
    setError('');
    try {
      const { answer } = await api('/matches/demo/ask', { method: 'POST', body: { question: text } });
      setHistory((list) => [{ id: Date.now(), question: text, answer }, ...list].slice(0, 4));
      setQuestion('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const listen = () => {
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.onresult = (event) => {
      const heard = event.results[0][0].transcript;
      setQuestion(heard);
      ask(heard);
    };
    recognition.onerror = () => setError('Voice input is unavailable. Please type your question.');
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  };

  return (
    <section id="ask" className="card !border-gold/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="card-title flex items-center gap-2">
          <Sparkles className="size-4 text-gold" /> Ask the Match
        </h2>
        <AiStatus ai={ai} />
      </div>
      <p className="text-xs text-muted">Answers come only from this match’s recorded deliveries.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="mt-3 flex gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">Your question about the match</label>
        <input id="ask-input" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} placeholder="Ask about the score…" className="field" />
        {Recognition && (
          <button type="button" onClick={listen} disabled={listening || busy} className={`btn-ghost !px-3 ${listening ? 'animate-pulse !border-danger' : ''}`} aria-label={listening ? 'Listening' : 'Ask by voice'}>
            <Mic className="size-4" />
          </button>
        )}
        <button className="btn-primary" disabled={busy || question.trim().length < 2}>Ask</button>
      </form>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1 lg:flex-wrap">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => ask(s)} disabled={busy} className="btn-ghost !min-h-9 shrink-0 !rounded-full !px-3 !text-xs">{s}</button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <div aria-live="polite" className="mt-3 space-y-3 empty:mt-0">
        {busy && <p className="skeleton px-3 py-3 text-sm text-muted">Checking the scorebook…</p>}
        {history.map((item) => (
          <div key={item.id} className="animate-slide rounded-lg bg-night p-3 text-sm">
            <p className="text-xs text-muted">{item.question}</p>
            <p className="mt-1">{item.answer}</p>
            {!item.answer.includes('can\u0027t answer') && (
              <p className="mt-2 flex items-center gap-1 text-xs text-live">
                <BadgeCheck className="size-3.5" /> From match data
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
