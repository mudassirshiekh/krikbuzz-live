import { Mic, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.js';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'How many wickets have fallen?',
  'Who has hit the most sixes?',
  'What is the required run rate?',
];
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

export default function Ask() {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);

  const ask = async (text) => {
    if (text.trim().length < 2 || busy) return;
    setBusy(true);
    setError('');
    try {
      const { answer } = await api('/matches/demo/ask', { method: 'POST', body: { question: text } });
      setHistory((list) => [{ id: Date.now(), question: text, answer }, ...list].slice(0, 5));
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
    <section className="card">
      <h2 className="card-title flex items-center gap-2">
        <Sparkles className="size-4 text-electric" /> Ask the Match
      </h2>
      <p className="text-xs text-muted">Answers come only from this match’s recorded deliveries.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => ask(s)} disabled={busy} className="btn-ghost !min-h-9 !px-3 !text-xs">
            {s}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="mt-3 flex gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">Your question about the match</label>
        <input
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={200}
          placeholder="Ask about the score…"
          className="field"
        />
        {Recognition && (
          <button type="button" onClick={listen} disabled={listening || busy} className={`btn-ghost ${listening ? 'animate-pulse' : ''}`} aria-label="Ask by voice">
            <Mic className="size-4" />
          </button>
        )}
        <button className="btn-primary" disabled={busy || question.trim().length < 2}>Ask</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <div aria-live="polite" className="mt-3 space-y-3">
        {busy && <div className="skeleton h-10" />}
        {history.map((item) => (
          <div key={item.id} className="animate-slide text-sm">
            <p className="text-muted">{item.question}</p>
            <p className="mt-1 rounded-xl bg-night px-3 py-2">{item.answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
