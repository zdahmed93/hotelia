'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  authApi,
  onSessionExpired,
  refreshSession,
  setSession,
  type AuthResponse,
} from '@/lib/session';

export type SignInResult = 'ok' | 'invalid' | 'rate-limited' | 'unreachable';

type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  /** The API did not answer (429, 5xx, network): the session may still be valid. */
  | { status: 'unavailable' }
  | { status: 'authenticated'; user: AuthResponse['user'] };

interface AuthContextValue {
  state: AuthState;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  /** Tries to restore the session again (after 'unavailable'). */
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Restore the session from the refresh cookie (page reload, reopened PWA). Only a 401 means
    // "signed out"; a 429, 5xx or network error keeps the cookie and offers a retry.
    refreshSession()
      .then((auth) => {
        if (!cancelled) {
          setState(auth ? { status: 'authenticated', user: auth.user } : { status: 'anonymous' });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'unavailable' });
      });
    const stop = onSessionExpired(() => {
      queryClient.clear();
      setState({ status: 'anonymous' });
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [queryClient, attempt]);

  const signIn = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    try {
      const { data, response } = await authApi.POST('/auth/login', {
        body: { email, password, client: 'web' },
      });
      if (data) {
        setSession(data);
        setState({ status: 'authenticated', user: data.user });
        return 'ok';
      }
      return response.status === 429 ? 'rate-limited' : 'invalid';
    } catch {
      return 'unreachable';
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await authApi.POST('/auth/logout', { body: { client: 'web' } });
    } finally {
      setSession(undefined);
      queryClient.clear();
      setState({ status: 'anonymous' });
    }
  }, [queryClient]);

  const value = useMemo(() => ({ state, signIn, signOut, retry }), [state, signIn, signOut, retry]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
