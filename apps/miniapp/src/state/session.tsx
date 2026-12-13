import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, type MeResponse, type SettingsPatch } from '@card-arena/shared-types';
import { api, ApiRequestError, errorText, setSessionToken, setUnauthorizedHandler } from '../lib/api';
import { getInitData, readStartParamFromUrl, setHapticsEnabled, haptic } from '../lib/telegram';
import { setSoundEnabled } from '../lib/sound';
import { tr } from '../i18n';

type Status = 'loading' | 'ready' | 'outside-telegram' | 'error';

interface SessionState {
  status: Status;
  error: string | null;
  me: MeResponse | null;
  startParam: string | null;
  retry: () => void;
  refresh: () => Promise<void>;
  updateSettings: (patch: SettingsPatch) => Promise<void>;
  consumeStartParam: () => void;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [startParam, setStartParam] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loggingIn = useRef(false);

  const login = useCallback(async () => {
    if (loggingIn.current) return;
    loggingIn.current = true;
    const initData = getInitData();
    if (!initData) {
      setStatus('outside-telegram');
      loggingIn.current = false;
      return;
    }
    setStatus('loading');
    try {
      const res = await api.login(initData);
      setSessionToken(res.token);
      setMe({ user: res.user, stats: res.stats, settings: res.settings });
      setStartParam(res.startParam ?? readStartParamFromUrl());
      setStatus('ready');
    } catch (e) {
      setError(errorText(e, tr('Не удалось войти')));
      setStatus('error');
    } finally {
      loggingIn.current = false;
    }
  }, []);

  useEffect(() => {
    void login();
  }, [login, attempt]);

  // Session expired mid-use: Telegram initData is still available, so silently log in again.
  useEffect(() => setUnauthorizedHandler(() => void login()), [login]);

  const settings = me?.settings ?? DEFAULT_SETTINGS;
  useEffect(() => {
    setHapticsEnabled(settings.haptics);
    setSoundEnabled(settings.sound);
  }, [settings.haptics, settings.sound]);

  const refresh = useCallback(async () => setMe(await api.me()), []);

  const updateSettings = useCallback(async (patch: SettingsPatch) => {
    // Optimistic update, rolled back if the server refuses (e.g. locked skin).
    let previous: MeResponse | null = null;
    setMe((m) => {
      previous = m;
      return m ? { ...m, settings: { ...m.settings, ...patch } } : m;
    });
    try {
      setMe(await api.updateSettings(patch));
    } catch (e) {
      setMe(previous);
      haptic.notify('error');
      throw e;
    }
  }, []);

  const value = useMemo<SessionState>(
    () => ({
      status, error, me, startParam,
      retry: () => setAttempt((a) => a + 1),
      refresh, updateSettings,
      consumeStartParam: () => setStartParam(null),
    }),
    [status, error, me, startParam, refresh, updateSettings],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/** For screens rendered only after login. */
export function useMe(): MeResponse {
  const { me } = useSession();
  if (!me) throw new Error('useMe before login');
  return me;
}
