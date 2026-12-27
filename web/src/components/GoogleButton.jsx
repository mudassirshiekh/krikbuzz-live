import { useEffect, useRef, useState } from 'react';

let loader;
const loadGoogle = () => {
  loader ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve(window.google);
    script.onerror = () => {
      loader = undefined;
      script.remove();
      reject(new Error('Google script failed to load'));
    };
    document.head.appendChild(script);
  });
  return loader;
};

/** The official button, rendered by Google Identity Services. */
export default function GoogleButton({ clientId, nonce, onCredential }) {
  const holder = useRef(null);
  const handler = useRef(onCredential);
  handler.current = onCredential;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    loadGoogle()
      .then((google) => {
        if (!active) return;
        google.accounts.id.initialize({ client_id: clientId, nonce, callback: (r) => handler.current(r.credential) });
        holder.current.replaceChildren();
        google.accounts.id.renderButton(holder.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: Math.min(400, holder.current.offsetWidth),
        });
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [clientId, nonce]);

  if (failed) {
    return <p className="text-center text-sm text-muted">Google sign-in couldn’t load. Use your email below.</p>;
  }
  // Light colour scheme stops browsers painting a box behind Google's iframe.
  return <div ref={holder} className="flex min-h-11 justify-center" style={{ colorScheme: 'light' }} />;
}
