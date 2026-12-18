import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MeResponse } from '../../shared/types';
import { api, ApiError, type AppConfig } from './api';

interface SessionState {
  loading: boolean;
  me: MeResponse | null;
  config: AppConfig | null;
  configError: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  setMe: (me: MeResponse | null) => void;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setMe(await api.me());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
      else throw e;
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setConfig(await api.config());
      } catch (e) {
        setConfigError(e instanceof Error ? e.message : 'Could not load settings.');
      }
      try {
        await refresh();
      } catch {
        setMe(null);
      } finally {
        setLoading(false);
      }
    })();
    const onSignedOut = () => setMe(null);
    window.addEventListener('auth:signed-out', onSignedOut);
    return () => window.removeEventListener('auth:signed-out', onSignedOut);
  }, [refresh]);

  const signOut = useCallback(async () => {
    try {
      await api.signOut();
    } finally {
      setMe(null);
      try {
        window.google?.accounts.id.disableAutoSelect();
      } catch {
        /* ignore */
      }
    }
  }, []);

  const value = useMemo(() => ({ loading, me, config, configError, refresh, signOut, setMe }), [loading, me, config, configError, refresh, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside provider');
  return v;
}

export const isStaffRole = (role?: string) => role === 'team' || role === 'instructor';

// Google Identity Services typings (the bits we use).
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (o: Record<string, unknown>) => void;
          renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
          disableAutoSelect: () => void;
          prompt: () => void;
        };
      };
    };
  }
}
