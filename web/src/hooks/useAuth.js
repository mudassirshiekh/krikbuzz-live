import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const KEY = 'krikbuzz.token';

export function useAuth() {
  const [session, setSession] = useState({ token: null, user: null });

  useEffect(() => {
    const token = localStorage.getItem(KEY);
    if (!token) return;
    api('/auth/me', { token })
      .then(({ user }) => setSession({ token, user }))
      .catch((error) => error.status === 401 && localStorage.removeItem(KEY));
  }, []);

  const authenticate = useCallback(async (mode, body) => {
    const { token, user } = await api(`/auth/${mode}`, { method: 'POST', body });
    localStorage.setItem(KEY, token);
    setSession({ token, user });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(KEY);
    setSession({ token: null, user: null });
  }, []);

  return { ...session, authenticate, logout };
}
