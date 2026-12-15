import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DayConflict, readDays, reconcile, writeDays, type Day } from './daySync';
import { diaryCheckpoint, readDiaryCheckpoint } from './diaryCache';

const date = '2026-12-01';
const base = { weight: 80, steps: 3000 };
const phone = { ...base, weight: 79 };
const tablet = { ...base, steps: 6000 };
const merged = { weight: 79, steps: 6000 };

describe('diary version comparison', () => {
  it.each([[phone, tablet], [tablet, phone]])('preserves independent edits in either order', async (first, second) => {
    let current: Day = base;
    const sb = {
      from: () => ({ select: () => ({ eq: () => ({ in: () => ({data:[{date,data:current}], count:1}) }) }) }),
      rpc: (name:string, args:{p_owner:string;p_rows:{prior:Day;next:Day}[]}) => {
        expect(name).toBe('sync_diary_days');
        expect(args.p_owner).toBe('owner');
        expect(args.p_rows[0].prior).toEqual(current);
        current = args.p_rows[0].next;
        return {data:{[date]:current}};
      },
    } as unknown as SupabaseClient;
    for (const entry of [first,second,second]) await writeDays(sb,'owner',{[date]:entry},{[date]:base});
    expect(current).toEqual(merged);
  });
  it('preserves unrelated fields in both conflict choices', () => {
    try { reconcile(date,base,{...phone, comment:'ok'},{...tablet,weight:78}); }
    catch (e) {
      expect(e).toBeInstanceOf(DayConflict);
      expect((e as DayConflict).localChoice).toEqual({...merged,comment:'ok'});
      expect((e as DayConflict).cloudChoice).toEqual({...merged,weight:78,comment:'ok'});
      return;
    }
    throw Error('silent overwrite');
  });
  it('does not delete a modified day or resurrect a removed day', () => {
    expect(()=>reconcile(date,base,null,tablet)).toThrow(DayConflict);
    expect(()=>reconcile(date,base,phone,null)).toThrow(DayConflict);
    expect(reconcile(date,base,null,base)).toBeNull();
    expect(reconcile(date,base,null,null)).toBeNull();
    expect(reconcile(date,base,{weight:80},phone)).toEqual({weight:79});
  });
  it('protects unseen Telegram updates', () => {
    const bot={...phone,botAt:{weight:300}};
    expect(reconcile(date,base,tablet,bot)).toEqual({...merged,botAt:bot.botAt});
  });
  it('treats related nutrition, report and workout values atomically', () => {
    expect(()=>reconcile(date,base,{...base,kcal:300},{...base,protein:70})).toThrow(DayConflict);
    expect(()=>reconcile(date,base,{...base,workoutMin:30},{...base,workoutType:'run'})).toThrow(DayConflict);
    expect(()=>reconcile(date,base,{...base,reportSentAt:3},{...base,reportNutrition:null})).toThrow(DayConflict);
  });
  it('does not trust a legacy edit with no base', () => {
    expect(()=>reconcile(date,undefined,phone,tablet)).toThrow(DayConflict);
  });
  it('persists baselines for pending dates only across offline restart', () => {
    const pending={days:[date],profile:false,bases:{[date]:base}};
    const saved=JSON.parse(JSON.stringify(diaryCheckpoint({days:{[date]:phone}},'cloud:a',pending)));
    const none={days:[],profile:false};
    expect(readDiaryCheckpoint(saved,'cloud:a',{days:{}},none).pending).toEqual(pending);
    expect(readDiaryCheckpoint(saved,'cloud:b',{days:{}},none).pending).toEqual(none);
  });
});

function fixture(size:number, cap=500, failure='') {
  const rows=Array.from({length:size},(_,i)=>({
    date:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10), data:{steps:i+1},
  }));
  const sb={from:()=>{
    let cursor='';
    const query={
      select:()=>query,eq:()=>query,order:()=>query,
      gt:(_:string,value:string)=>{cursor=value;return query;},
      limit:(n:number)=>{
        const rest=rows.filter(r=>r.date>cursor);
        if(cursor && failure==='error') throw Error('offline');
        const count=rest.length+(cursor && failure==='changed'?1:0);
        return {count,data:cursor && failure==='empty'?[]:rest.slice(0,Math.min(cap,n))};
      },
    };
    return query;
  }} as unknown as SupabaseClient;
  return {sb,rows};
}
describe('complete history',()=>{
  it.each([0,499,500,501,1000,1250])('loads all %i days',async size=>{
    const {sb,rows}=fixture(size);
    expect(await readDays(sb,'owner')).toEqual(Object.fromEntries(rows.map(r=>[r.date,r.data])));
  });
  it('continues under a smaller server limit',async()=>{
    expect(Object.keys(await readDays(fixture(1250,137).sb,'owner'))).toHaveLength(1250);
  });
  it.each(['error','changed','empty'])('rejects partial results on %s',async failure=>{
    await expect(readDays(fixture(501,500,failure).sb,'owner')).rejects.toThrow();
  });
});
