import { useCallback, useEffect, useRef, useState } from 'react';
import { COMMENT_REPLY_MAX } from '../core/coachConversation';
import { load, save } from '../data/storage';

type Drafts = Record<string, string>;
const LIMIT = 40;
const EMPTY: Drafts = Object.freeze({});

function sanitize(raw: unknown): Drafts {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY;
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) =>
    /^[\w:-]{1,140}$/.test(k) && typeof v === 'string' && v.trim() && Array.from(v).length <= COMMENT_REPLY_MAX).slice(-LIMIT));
}

/** Disjoint role + account keys. Demo drafts never leave memory. */
export function useMessageDrafts(scope: string) {
  const storageKey = scope.startsWith('demo:') ? null : 'message_drafts_v1_' + scope;
  const [state, setState] = useState<{ scope: string; values: Drafts; unavailable?: boolean }>({ scope, values: EMPTY });
  const draftRef = useRef<{ scope: string; values: Drafts; touched: Set<string>; ready: boolean }>({ scope, values: EMPTY, touched: new Set(), ready: !storageKey });
  const writes = useRef(Promise.resolve());
  const persist = useCallback((next: Drafts) => {
    if (!storageKey) return;
    writes.current = writes.current.then(async () => {
      const ok = await save(storageKey, next);
      if (!ok) setState(old => old.scope === scope && !old.unavailable ? { ...old, unavailable: true } : old);
    });
  }, [scope, storageKey]);
  useEffect(() => {
    if (draftRef.current.scope !== scope) draftRef.current = { scope, values: EMPTY, touched: new Set(), ready: !storageKey };
    if (!storageKey) return;
    let active = true;
    void writes.current.then(() => load<unknown>(storageKey, null)).then(result => {
      if (!active || draftRef.current.scope !== scope) return;
      const draft = draftRef.current;
      const restored = { ...sanitize(result) };
      for (const id of draft.touched) {
        const text = draft.values[id];
        if (text) restored[id] = text; else delete restored[id];
      }
      draft.values = restored;
      draft.ready = true;
      setState({ scope, values: restored });
      if (draft.touched.size) persist(restored);
      draft.touched.clear();
    });
    return () => { active = false; };
  }, [scope, storageKey, persist]);
  const setDraft = useCallback((id: string, text: string, expected?: string) => {
    const draft = draftRef.current;
    if (draft.scope !== scope || (expected !== undefined && (draft.values[id] ?? '') !== expected)) return;
    const values = { ...draft.values };
    delete values[id];
    if (text) values[id] = text;
    draft.values = Object.fromEntries(Object.entries(values).slice(-LIMIT));
    setState(old => ({ scope, values: draft.values, unavailable: old.scope === scope ? old.unavailable : false }));
    if (draft.ready) persist(draft.values); else draft.touched.add(id);
  }, [scope, persist]);
  return { drafts: state.scope === scope ? state.values : EMPTY, setDraft, draftUnavailable: state.scope === scope && state.unavailable };
}
