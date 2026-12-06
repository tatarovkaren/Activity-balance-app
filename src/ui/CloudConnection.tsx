import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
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

export function CloudConnectionButton({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const state = useContext(Context);
  const t = useTheme();
  const { tx } = useI18n();
  const color = state === 'connected' ? (t.dark ? '#8CE5AA' : '#127642')
    : state === 'offline' ? (t.dark ? '#FF9A9A' : '#B42328') : t.muted;
  const mark = state === 'connected' ? '✓' : state === 'offline' ? '×' : '·';
  return <Pressable accessibilityRole="button" accessibilityLabel={tx.connection[state]} accessibilityState={{ expanded }}
    testID="cloudConnection" onPress={onToggle} style={({ pressed }) => ({
      minWidth: 44, minHeight: 44, borderRadius: 8, borderColor: t.line, borderWidth: 1, backgroundColor: t.card,
      flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1,
    })}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 16, gap: 2, flexDirection: 'row', alignItems: 'flex-end' }}>
      {[6, 10, 14].map(h => <View key={h} style={{ width: 3, height: h, backgroundColor: color, borderRadius: 2 }} />)}
    </View>
    <T bold color={color} size={14} testID={'cloudConnection-' + state}>{mark}</T>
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
