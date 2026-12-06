import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { COACH_NOTICE_MESSAGE, COACH_NOTICE_PARAM, isCoachNoticeId, type CoachNoticeTarget } from '../core/coachNotice';
import { resolveCoachNotice } from '../data/cloud';

const KEY = 'ab.pendingCoachNotice';

function store(id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(KEY, id);
    else window.sessionStorage.removeItem(KEY);
  } catch { /* URL/state still work in private browsers. */ }
}

function initialNotice() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const id = new URL(window.location.href).searchParams.get(COACH_NOTICE_PARAM);
  if (isCoachNoticeId(id)) return id;
  try {
    const pending = window.sessionStorage.getItem(KEY);
    return isCoachNoticeId(pending) ? pending : null;
  } catch { return null; }
}

function clearNotice(id: string) {
  store(null);
  const url = new URL(window.location.href);
  if (url.searchParams.get(COACH_NOTICE_PARAM) === id) {
    url.searchParams.delete(COACH_NOTICE_PARAM);
    window.history.replaceState(window.history.state, '', url);
  }
}

export type ResolvedCoachNotice = CoachNoticeTarget & { noticeId: string };

export function useCoachNotice(canResolve: boolean, owner: string) {
  const [id, setId] = useState(initialNotice);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ owner: string; id: string; target?: ResolvedCoachNotice; error?: 'unavailable' | 'offline' }>();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.serviceWorker) return;
    const receive = (event: MessageEvent) => {
      if (event.data?.type !== COACH_NOTICE_MESSAGE || !isCoachNoticeId(event.data.id)) return;
      if (event.source !== navigator.serviceWorker.controller && !(event.source instanceof ServiceWorker && new URL(event.source.scriptURL).origin === window.location.origin)) return;
      store(event.data.id);
      setId(event.data.id);
      setAttempt(n => n + 1);
      event.ports[0]?.postMessage(true);
    };
    navigator.serviceWorker.addEventListener('message', receive);
    return () => navigator.serviceWorker.removeEventListener('message', receive);
  }, []);
  useEffect(() => {
    if (!id || Platform.OS !== 'web') return;
    store(id); // Survive the existing sign-in redirect, which strips query parameters.
  }, [id]);
  useEffect(() => {
    if (!id || !canResolve) return;
    let active = true;
    resolveCoachNotice(id).then(target => {
      if (!active) return;
      clearNotice(id);
      setState(target ? { owner, id, target: { ...target, noticeId: id } } : { owner, id, error: 'unavailable' });
    }).catch(() => {
      if (active) setState({ owner, id, error: 'offline' });
    });
    return () => { active = false; };
  }, [id, canResolve, owner, attempt]);

  const result = state?.owner === owner && state.id === id ? state : undefined;
  return {
    target: result?.target,
    error: result?.error,
    retry: () => { setState(undefined); setAttempt(n => n + 1); },
    dismiss: () => { if (id && Platform.OS === 'web') clearNotice(id); setId(null); setState(undefined); },
  };
}
