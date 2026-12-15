import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE } from '../core/types';
import { mergeDashboard } from './dashboard';
import { applyDraft, patchAcknowledged, pendingChanges, pendingDraft, sameComments } from './diaryQueue';
import type { AppData } from './store';

vi.mock('./cloud', () => ({}));
const date = '2026-12-10';
const days = { [date]: { weight: 72 } };
const row = {client_id:'a', name:'QA', days, profile:DEFAULT_PROFILE, tag:'first'};
const unchanged = {client_id:'a', tag:'first'};

describe('dashboard cache', () => {
  it('preserves identity for unchanged rows, removes revoked clients', () => {
    const initial=mergeDashboard([], [row,{...row,client_id:'b'}], null);
    expect(mergeDashboard(initial,[unchanged,{...unchanged,client_id:'b'}],null)).toBe(initial);
    const next=mergeDashboard(initial,[unchanged],null);
    expect(next).toHaveLength(1);
    expect(next[0]).toBe(initial[0]);
  });
  it('cannot reuse a summary as the full diary or keep a stale projection', () => {
    const initial=mergeDashboard([],[row],null);
    expect(()=>mergeDashboard(initial,[unchanged],'a')).toThrow();
    const details=mergeDashboard(initial,[{...row,tag:'new'}],'a');
    expect(details[0].full).toBe(true);
    expect(()=>mergeDashboard(details,[unchanged],null)).toThrow();
    expect(mergeDashboard(details,[row],null)[0].full).toBe(false);
  });
});
describe('local checkpoint and pending changes',()=>{
  it('ignores an identical poll and detects a changed message or removal',()=>{
    const c={id:'1',date,createdAt:date,text:'a'};
    expect(sameComments(undefined,[])).toBe(true);
    expect(sameComments([c],[{...c}])).toBe(true);
    expect(sameComments([c],[{...c,text:'b'}])).toBe(false);
    expect(sameComments([c],[])).toBe(false);
  });
  it('keeps a concurrent input when an older server response arrives',()=>{
    const cur={days:{[date]:{weight:71}}};
    expect(patchAcknowledged(cur,days,{[date]:null})).toBe(cur);
    expect(patchAcknowledged({days},days,{[date]:null}).days).toEqual({});
    expect(patchAcknowledged({days},days,{[date]:{weight:72,steps:3000}}).days[date]).toHaveProperty('steps',3000);
  });
  it('preserves explicit deletes and baselines across sign out',()=>{
    const removed='2026-12-09';
    const state={days,profile:DEFAULT_PROFILE,keep:{},refs:[],photoUsage:[],consent:{}} satisfies AppData;
    const queue={days:[date,removed],profile:false,bases:{[removed]:{weight:70}}};
    const draft=pendingDraft(state,queue);
    expect(draft.bases).toEqual(queue.bases);
    expect(draft.days).toEqual(pendingChanges(days,queue.days));
    expect(applyDraft({...state,days:{[removed]:{weight:70}}},draft).days).toEqual(days);
  });
});
