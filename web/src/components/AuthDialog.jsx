import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export default function AuthDialog({ open, onClose, authenticate }) {
  const dialog = useRef(null);
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authenticate(mode, Object.fromEntries(new FormData(event.currentTarget)));
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const signup = mode === 'signup';

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="auth-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-line bg-panel p-5 text-white backdrop:bg-black/70"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 id="auth-title" className="text-xl font-bold">
          {signup ? 'Create your fan account' : 'Welcome back'}
        </h2>
        <button type="button" onClick={onClose} className="btn size-11 px-0" aria-label="Close">
          <X className="size-5" />
        </button>
      </div>
      <form onSubmit={submit} className="space-y-3">
        {signup && (
          <label className="block text-sm text-muted">
            Display name
            <input name="name" required maxLength={50} autoComplete="nickname" className="field mt-1" />
          </label>
        )}
        <label className="block text-sm text-muted">
          Email
          <input name="email" type="email" required autoComplete="email" className="field mt-1" />
        </label>
        <label className="block text-sm text-muted">
          Password
          <input
            name="password"
            type="password"
            required
            minLength={signup ? 8 : 1}
            autoComplete={signup ? 'new-password' : 'current-password'}
            className="field mt-1"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Please wait…' : signup ? 'Sign up' : 'Sign in'}
        </button>
      </form>
      <button
        type="button"
        className="mt-3 w-full cursor-pointer py-2 text-sm text-muted underline"
        onClick={() => {
          setMode(signup ? 'login' : 'signup');
          setError('');
        }}
      >
        {signup ? 'Already have an account? Sign in' : 'New here? Create an account'}
      </button>
    </dialog>
  );
}
