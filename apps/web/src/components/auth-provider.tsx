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
  | { status: 'authenticated'; user: AuthResponse['user'] };

interface AuthContextValue {
  state: AuthState;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    // Restore the session from the refresh cookie (page reload, reopened PWA).
    refreshSession()
      .then((auth) => {
        if (!cancelled) {
          setState(auth ? { status: 'authenticated', user: auth.user } : { status: 'anonymous' });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'anonymous' });
      });
    const stop = onSessionExpired(() => {
      queryClient.clear();
      setState({ status: 'anonymous' });
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [queryClient]);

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

  const value = useMemo(() => ({ state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
