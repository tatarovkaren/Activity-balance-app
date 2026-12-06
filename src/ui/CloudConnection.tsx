import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { supabase } from '../data/cloud';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { T } from './kit';
import { useTheme } from './theme';

type State = 'connected' | 'offline' | 'checking' | 'local';
const Context = createContext<State>('local');

export function CloudConnectionProvider({ children }: { children: React.ReactNode }) {
  const { session, ready } = useStore();
  const userId = ready && session.mode === 'cloud' && session.role === 'client' ? session.userId : '';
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
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

const arrow = 'M7.8 29.2C5.8 20.9 12.3 13 20.5 13H30.8V9.7Q30.8 8.1 32.2 9.1L41.1 16.4Q42.2 17.3 41.1 18.2L32.2 25.4Q30.8 26.4 30.8 24.8V21H20.5C16.4 21 13.4 23.8 13.1 26.2Z';

export function CloudConnectionButton({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const state = useContext(Context);
  const { tx } = useI18n();
  const linked = state === 'connected';
  const color = linked ? '#A8F681' : '#FF827A';
  const outline = linked ? '#1A6042' : '#8F2A40';
  return <Pressable accessibilityRole="button" accessibilityLabel={tx.connection[state]} accessibilityState={{ expanded }}
    testID="cloudConnection" onPress={onToggle} style={({ pressed }) => ({
      width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1,
    })}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={'cloudConnection-' + state}>
      <Svg width={40} height={40} viewBox="0 0 48 48">
        <Defs>
          <LinearGradient id="diaryServerBlue" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#42B3E9" />
            <Stop offset="100%" stopColor="#215AD8" />
          </LinearGradient>
        </Defs>
        <Rect width={48} height={48} rx={5.2} fill="url(#diaryServerBlue)" />
        <Path d={arrow} fill={color} stroke={outline} strokeWidth={0.55} />
        <Path d={arrow} fill={color} stroke={outline} strokeWidth={0.55} transform="rotate(180 24 24)" />
      </Svg>
    </View>
  </Pressable>;
}

export function CloudConnectionDetail() {
  const state = useContext(Context);
  const t = useTheme();
  const { tx } = useI18n();
  const { localSaveFailed } = useStore();
  return <View testID="cloudConnectionDetail" style={{ borderWidth: 1, borderColor: t.line, backgroundColor: t.card, borderRadius: 12, padding: 10, marginBottom: 8 }}>
    <T bold size={13}>{tx.connection[state]}</T>
    <T muted size={12}>{localSaveFailed ? tx.connection.saveWarning : tx.connection[`${state}Hint` as const]}</T>
  </View>;
}
