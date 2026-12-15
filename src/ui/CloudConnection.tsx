import { DiaryConflict } from './DiaryConflict';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { supabase } from '../data/cloud';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, T } from './kit';
import { diaryBadgeHeight, DIARY_MODE_FILL } from './palette';

type State = 'connected' | 'offline' | 'checking' | 'local';
const Context = createContext<{ state: State; check: () => Promise<void> }>({ state: 'local', check: async () => {} });

export function CloudConnectionProvider({ children }: { children: React.ReactNode }) {
  const { session, ready } = useStore();
  const userId = ready && session.mode === 'cloud' && session.role === 'client' ? session.userId : '';
  const probeRef = useRef<(() => Promise<void>) | null>(null);
  const check = useCallback(async () => { await probeRef.current?.(); }, []);
  const [status, setStatus] = useState<{ userId: string; state: State }>();
  useEffect(() => {
    const client = userId && supabase();
    if (!client) return;
    let active = true;
    let flight: AbortController | undefined;
    let lastCheck = 0;
    const set = (state: State) => { if (active) setStatus({ userId, state }); };
    const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
    const offline = () => {
      flight?.abort();
      flight = undefined;
      set('offline');
    };
    const probe = async (force = false) => {
      if (isWeb && navigator.onLine === false) { offline(); return; }
      if (isWeb && document.visibilityState === 'hidden') return;
      if (!active || flight || (!force && Date.now() - lastCheck < 3000)) return;
      lastCheck = Date.now();
      const request = new AbortController();
      flight = request;
      const deadline = setTimeout(() => request.abort(), 6500);
      try {
        // HEAD is a real request to the same authenticated data service. No
        // profile values are transferred, and an empty new profile is still OK.
        const { error } = await client.from('profiles').select('id', { head: true })
          .eq('id', userId).abortSignal(request.signal);
        if (flight === request) set(error ? 'offline' : 'connected');
      } catch {
        if (flight === request) set('offline');
      } finally {
        clearTimeout(deadline);
        if (flight === request) flight = undefined;
      }
    };
    probeRef.current = () => probe(true);
    const resume = () => { void probe(true); };
    const app = AppState.addEventListener('change', state => { if (state === 'active') resume(); });
    if (isWeb) {
      window.addEventListener('online', resume);
      window.addEventListener('offline', offline);
      document.addEventListener('visibilitychange', resume);
    }
    const timer = setInterval(() => { if (isWeb || AppState.currentState === 'active') void probe(); }, 30_000);
    void probe(true);
    return () => {
      active = false;
      probeRef.current = null;
      flight?.abort();
      clearInterval(timer);
      app.remove();
      if (isWeb) {
        window.removeEventListener('online', resume);
        window.removeEventListener('offline', offline);
        document.removeEventListener('visibilitychange', resume);
      }
    };
  }, [userId]);
  const value = !userId ? 'local' : status?.userId === userId ? status.state : 'checking';
  return <Context.Provider value={{ state: value, check }}>{children}<DiaryConflict /></Context.Provider>;
}

const arrow = 'M7.8 29.2C5.8 20.9 12.3 13 20.5 13H30.8V9.7Q30.8 8.1 32.2 9.1L41.1 16.4Q42.2 17.3 41.1 18.2L32.2 25.4Q30.8 26.4 30.8 24.8V21H20.5C16.4 21 13.4 23.8 13.1 26.2Z';

export function CloudConnectionButton({ expanded, onOpen, compact = false }: { expanded: boolean; onOpen: () => void; compact?: boolean }) {
  const { state } = useContext(Context);
  const { tx } = useI18n();
  const linked = state === 'connected';
  const color = linked ? '#A8F681' : '#FF827A';
  const outline = linked ? '#1A6042' : '#8F2A40';
  const size = diaryBadgeHeight(compact);
  return <Pressable accessibilityRole="button" accessibilityLabel={tx.connection[state]} accessibilityState={{ expanded }}
    testID="cloudConnection" onPress={onOpen} style={({ pressed }) => ({
      width: compact ? 28 : 36, height: 36, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1,
    })}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={'cloudConnection-' + state}>
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Rect width={48} height={48} rx={11} fill={DIARY_MODE_FILL} />
        <G transform="matrix(0.92 0 0 1 1.92 0)">
          <Path d={arrow} fill={color} stroke={outline} strokeWidth={0.55} />
          <Path d={arrow} fill={color} stroke={outline} strokeWidth={0.55} transform="rotate(180 24 24)" />
        </G>
      </Svg>
    </View>
  </Pressable>;
}

export function CloudConnectionDetail({ onDismiss }: { onDismiss: () => void }) {
  const { state, check } = useContext(Context);
  const { tx, lang } = useI18n();
  const { localSaveFailed, retryCloud, session, sync } = useStore();
  const [retrying, setRetrying] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const inFlight = useRef(false);
  const showRetry = session.mode === 'cloud' && (retrying || state === 'offline' || sync.kind === 'offline');
  const retry = async () => {
    if (inFlight.current || sync.kind === 'busy') return;
    inFlight.current = true;
    setRetrying(true);
    setAttempted(true);
    try {
      await Promise.all([retryCloud(), check()]);
    } finally {
      inFlight.current = false;
      setRetrying(false);
    }
  };
  const hint = localSaveFailed ? tx.connection.saveWarning
    : state === 'connected' && sync.kind === 'offline'
      ? sync.code === 'offlineSaved' ? tx.sync.offlineSaved : tx.sync.offlinePull
      : tx.connection[`${state}Hint` as const];
  const result = attempted && !retrying && sync.kind === 'ok' && sync.at
    ? sync.code === 'saved' ? tx.sync.saved(sync.at) : tx.sync.synced(sync.at) : undefined;
  return <View testID="cloudConnectionDetail" style={{ gap: 8 }}>
    <Pressable accessibilityRole="button" accessibilityHint={tx.connection.dismissHint} onPress={onDismiss}
      testID="anchoredDialogDismissContent" style={{ gap: 4 }}>
      <T bold size={16}>{localSaveFailed ? tx.connection.saveWarningTitle : tx.connection[state]}</T>
      <T muted size={12}>{hint}</T>
      {session.mode === 'cloud' && <T muted size={12}>{lang === 'ru'
        ? 'Локальная копия хранится на устройстве. Дождись подтверждения синхронизации перед сменой устройства. Если одно поле изменилось в двух местах, приложение предложит выбрать значение.'
        : 'A local copy stays on this device. Wait for sync confirmation before switching devices. If both devices change the same field, you can choose which value to keep.'}</T>}
    </Pressable>
    {showRetry ? <Btn small title={retrying || sync.kind === 'busy' ? tx.connection.retrying : tx.connection.retrySync}
      disabled={retrying || sync.kind === 'busy'} onPress={() => void retry()} testID="retryCloudConnection"
      style={{ minHeight: 44 }} /> : null}
    {result ? <View accessibilityLiveRegion="polite" testID="cloudConnectionRetryResult"><T muted size={12}>{result}</T></View> : null}
  </View>;
}
