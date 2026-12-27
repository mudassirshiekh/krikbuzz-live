import { Check, Circle, Eye, EyeOff, Loader2, Lock, Mail, User, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import GoogleButton from './GoogleButton.jsx';

const bytes = (value) => new TextEncoder().encode(value).length;
const RULES = [
  ['At least 8 characters', (p) => p.length >= 8],
  ['No longer than 72 characters', (p) => p.length > 0 && bytes(p) <= 72],
];

function validate(mode, { name, email, password }) {
  const errors = {};
  if (mode === 'signup' && !name.trim()) errors.name = 'Enter a display name.';
  if (mode !== 'link' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Enter a valid email address.';
  if (!password) errors.password = 'Enter your password.';
  else if (mode === 'signup' && !RULES.every(([, ok]) => ok(password))) errors.password = 'Choose a password that meets the rules below.';
  return errors;
}

function Field({ id, label, icon: Icon, error, children, ...input }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-muted">{label}</label>
      <div className="relative mt-1">
        <Icon aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`field !pl-10 ${children ? '!pr-12' : ''} ${error ? '!border-danger' : ''}`}
          {...input}
        />
        {children}
      </div>
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}

function AuthPanel({ onClose, authenticate }) {
  const [mode, setMode] = useState('login'); // login | signup | link
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [google, setGoogle] = useState(null);
  const [credential, setCredential] = useState('');
  const form = useRef(null);

  // Each request issues a fresh one-time nonce. The button stays hidden unless configured.
  const loadConfig = useCallback(() => {
    api('/auth/google/config')
      .then((data) => setGoogle(data.enabled ? data : null))
      .catch(() => setGoogle(null));
  }, []);
  useEffect(loadConfig, [loadConfig]);

  const switchTo = (next) => {
    setMode(next);
    setErrors({});
    setError('');
    setVisible(false);
    setValues((v) => ({ ...v, password: '' }));
  };

  const attempt = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      await authenticate(path, body);
      onClose();
    } catch (failure) {
      if (failure.code === 'ACCOUNT_EXISTS') {
        setCredential(body.credential);
        switchTo('link');
      }
      setError(failure.message);
      // An expired or rejected Google token needs a new nonce and button.
      if (path === 'google' && ['GOOGLE_NONCE', 'GOOGLE_INVALID'].includes(failure.code)) {
        if (mode === 'link') switchTo('login');
        setError(failure.message);
        loadConfig();
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    const found = validate(mode, values);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) return form.current.querySelector(`#auth-${first}`)?.focus();
    const { name, email, password } = values;
    if (mode === 'link') return attempt('google', { credential, password });
    return attempt(mode, mode === 'signup' ? { name: name.trim(), email: email.trim(), password } : { email: email.trim(), password });
  };

  const bind = (key) => ({
    value: values[key],
    onChange: (e) => {
      setValues((v) => ({ ...v, [key]: e.target.value }));
      setErrors((current) => ({ ...current, [key]: undefined }));
    },
  });
  const signup = mode === 'signup';
  const linking = mode === 'link';

  return (
    <div className="p-5 sm:p-6">
      <button type="button" onClick={onClose} className="btn absolute right-2 top-2 size-11 px-0 text-muted" aria-label="Close">
        <X className="size-5" />
      </button>

      <div className="flex items-center gap-2">
        <img src="/favicon.svg" alt="" className="size-8" />
        <p className="score-digits text-xl uppercase tracking-wide">
          Krikbuzz <span className="text-gold">Live</span>
        </p>
      </div>
      <h2 id="auth-title" className="score-digits mt-4 text-4xl">
        {linking ? 'Link your account.' : 'Get in the game.'}
      </h2>
      <p className="mt-2 text-sm text-muted">
        {linking
          ? 'Confirm your password once, and Google will sign you in from then on.'
          : 'Call the next over, climb the leaderboard and join the fan chat.'}
      </p>

      {google && !linking && (
        <div className="mt-5">
          <GoogleButton clientId={google.clientId} nonce={google.nonce} onCredential={(token) => attempt('google', { credential: token })} />
          <p className="mt-4 flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" /> or use email <span className="h-px flex-1 bg-line" />
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 animate-slide rounded-lg border border-danger/60 bg-danger/10 px-3 py-2 text-sm">
          {error}
        </p>
      )}

      <form key={mode} ref={form} noValidate onSubmit={submit} className="mt-4 animate-slide space-y-3">
        {signup && <Field id="auth-name" name="name" label="Display name" icon={User} error={errors.name} maxLength={50} autoComplete="nickname" {...bind('name')} />}
        {!linking && <Field id="auth-email" name="email" type="email" label="Email" icon={Mail} error={errors.email} autoComplete="email" {...bind('email')} />}
        <Field
          id="auth-password"
          name="password"
          type={visible ? 'text' : 'password'}
          label="Password"
          icon={Lock}
          error={errors.password}
          autoComplete={signup ? 'new-password' : 'current-password'}
          {...bind('password')}
        >
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className="absolute right-0 top-0 grid size-11 cursor-pointer place-items-center text-muted hover:text-white"
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </Field>

        {signup && (
          <ul aria-label="Password requirements" className="space-y-1">
            {RULES.map(([label, ok]) => {
              const met = ok(values.password);
              return (
                <li key={label} className={`flex items-center gap-2 text-xs ${met ? 'text-live' : 'text-muted'}`}>
                  {met ? <Check className="size-3.5" /> : <Circle className="size-3.5" />}
                  {label}
                  <span className="sr-only">{met ? ' (met)' : ' (not met)'}</span>
                </li>
              );
            })}
          </ul>
        )}

        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 aria-hidden className="size-4 animate-spin" />}
          {busy ? 'Please wait…' : linking ? 'Confirm and link' : signup ? 'Create account' : 'Sign in'}
        </button>
      </form>

      <button type="button" disabled={busy} onClick={() => switchTo(mode === 'login' ? 'signup' : 'login')} className="mt-2 min-h-11 w-full cursor-pointer text-sm text-muted hover:text-white">
        {linking ? 'Use a different sign-in method' : signup ? <>Already have an account? <span className="font-semibold text-gold">Sign in</span></> : <>New here? <span className="font-semibold text-gold">Create an account</span></>}
      </button>
      <button type="button" onClick={onClose} className="btn-ghost w-full">Continue as Guest</button>
    </div>
  );
}

/** A native modal dialog: focus stays inside, Escape closes, and focus returns to the opener. */
export default function AuthDialog({ open, onClose, authenticate }) {
  const dialog = useRef(null);

  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="auth-title"
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(26rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-line border-t-gold bg-panel text-white shadow-2xl backdrop:bg-black/75"
    >
      {open && <AuthPanel onClose={onClose} authenticate={authenticate} />}
    </dialog>
  );
}
