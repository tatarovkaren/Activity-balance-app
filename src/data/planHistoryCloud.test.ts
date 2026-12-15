import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { DEFAULT_PROFILE,type Profile,type DayMap } from '../core/types';
import { capturePlan,dayPlan,mergePlanHistory,withGoal,type PlanSnapshot } from '../core/targets';
import { shiftDate } from '../core/dates';
import { diaryCheckpoint,readDiaryCheckpoint } from './diaryCache';

const backend=vi.hoisted(()=>({
  profiles:new Map<string,{data:unknown;anomaly_keep:unknown}>(),
  ledger:new Map<string,{user_id:string;id:string;snapshot:unknown}>(),
  fail:false,
  ledgerCalls:0,
}));
vi.mock('react-native',()=>({Platform:{OS:'web'}}));
vi.mock('@supabase/supabase-js',()=>({
  isAuthRetryableFetchError:()=>false,
  createClient:()=>({
    from:(table:string)=>({
      select:()=>({
        eq:(_column:string,user:string)=>{
          if(table==='profiles') return {maybeSingle:async()=>({data:structuredClone(backend.profiles.get(user)??null),error:null})};
          if(table==='day_entries') return { order:()=>({limit:async()=>({data:[],count:0,error:null})}) };
          if(table==='plan_history') {
            backend.ledgerCalls++;
            return {order:()=>({range:async(from:number,to:number)=>({data:[...backend.ledger.values()].filter(r=>r.user_id===user).sort((a,b)=>a.id.localeCompare(b.id)).slice(from,to+1).map(r=>({snapshot:structuredClone(r.snapshot)})),error:null})})};
          }
          throw Error('Unexpected select '+table);
        }
      }),
      upsert:async(rows:unknown,opts?:{onConflict?:string;ignoreDuplicates?:boolean})=>{
        if(table==='plan_history'){
          backend.ledgerCalls++;
          if(backend.fail) return {error:new Error('offline')};
          if(opts?.onConflict!=='user_id,id'||!opts.ignoreDuplicates) throw Error('append-only upsert required');
          for(const r of rows as {user_id:string;id:string;snapshot:unknown}[]){
            const key=r.user_id+':'+r.id;
            if(!backend.ledger.has(key)) backend.ledger.set(key,structuredClone(r));
          }
        } else if(table==='profiles'){
          const r=rows as {id:string;data:unknown;anomaly_keep:unknown};
          backend.profiles.set(r.id,{data:structuredClone(r.data),anomaly_keep:structuredClone(r.anomaly_keep)});
        } else throw Error('Unexpected upsert '+table);
        return {error:null};
      }
    })
  })
}));

const start='2026-06-01',today=shiftDate(start,56);
const days:DayMap=Object.fromEntries(Array.from({length:56},(_,i)=>[shiftDate(start,i),{weight:90-i*.04,kcal:2300,steps:8000}]));
const p:Profile={...DEFAULT_PROFILE,heightCm:180,birthDate:'1986-01-01',goals:[{start,mode:'deficit'}]};
const first=()=>capturePlan(p,days,{},today,1000);
function revision(base:Profile,kcal:number,at:number){
  return capturePlan({...base,goals:withGoal(base.goals,{start:today,mode:'deficit',kcalManual:kcal})},days,{},today,at,true);
}
describe('SAFE-04 cloud transport with simulated server (not actual OAuth/RLS)',()=>{
  beforeEach(()=>{
    vi.resetModules();backend.profiles.clear();backend.ledger.clear();backend.fail=false;backend.ledgerCalls=0;
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL','https://fixture.example');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY','test-key');
    vi.stubEnv('EXPO_PUBLIC_PLAN_HISTORY','1');
  });
  afterEach(()=>vi.unstubAllEnvs());
  it('push and fresh repository pull keep snapshot separate from curator-visible profile',async()=>{
    const {supabaseRepo}=await import('./cloud');
    const saved=first();
    await supabaseRepo('owner').pushProfile(saved,{});
    expect(backend.profiles.get('owner')?.data).not.toHaveProperty('planHistory');
    vi.resetModules();
    const {supabaseRepo:afterLogin}=await import('./cloud');
    const pulled=await afterLogin('owner').pull();
    expect(pulled.profile?.planHistory).toEqual(saved.planHistory);
    const restored=dayPlan(pulled.profile!,days,{},today);
    expect(restored.kind==='ok'&&restored.targets.kcal).toBe(saved.planHistory![0].targets.kcal);
  });
  it('round-trips a private maintenance range and independent restore keys without writing any diary record',async()=>{
    const {supabaseRepo}=await import('./cloud');
    const repo=supabaseRepo('owner');
    const maintenanceCorridor={low:76.1, high:79};
    const keep={'2026-06-05:weight':'explicit'} as const;
    await repo.pushProfile({...p,maintenanceCorridor},keep);
    expect(backend.profiles.get('owner')?.data).not.toHaveProperty('maintenanceCorridor');
    const pulled=await supabaseRepo('owner').pull();
    expect(pulled.profile?.maintenanceCorridor).toEqual(maintenanceCorridor);
    expect(pulled.keep).toEqual(keep);
    expect(pulled.days).toEqual({});
    await repo.pushProfile({...p,maintenanceCorridor:undefined},keep);
    expect((await repo.pull()).profile?.maintenanceCorridor).toBeUndefined();
  });
  it('two offline devices append independent revisions without overwriting first record',async()=>{
    const {supabaseRepo}=await import('./cloud');
    const a=supabaseRepo('owner'),b=supabaseRepo('owner'),saved=first();
    await a.pushProfile(saved,{});
    const x=revision(saved,2100,2000),y=revision(saved,2200,3000);
    await a.pushProfile(x,{});await b.pushProfile(y,{});
    const latest=await a.pull();
    expect(latest.profile?.planHistory).toEqual(mergePlanHistory(saved.planHistory,x.planHistory,y.planHistory));
    expect(latest.profile?.planHistory).toHaveLength(3);
    expect(latest.profile?.planHistory?.[0]).toEqual(saved.planHistory?.[0]);
  });
  it('failed append keeps checkpoint pending; retry is idempotent',async()=>{
    const {supabaseRepo}=await import('./cloud');
    const repo=supabaseRepo('owner'),saved=first();
    const empty={profile:p,days:{} as DayMap};
    const checkpoint=JSON.parse(JSON.stringify(diaryCheckpoint({profile:saved,days},'cloud:owner',{days:[],profile:true})));
    backend.fail=true;
    await expect(repo.pushProfile(saved,{})).rejects.toThrow('offline');
    const restored=readDiaryCheckpoint(checkpoint,'cloud:owner',empty,{days:[],profile:false});
    expect(restored.pending.profile).toBe(true);
    expect(restored.data.profile.planHistory).toEqual(saved.planHistory);
    backend.fail=false;await repo.pushProfile(restored.data.profile,{});await repo.pushProfile(restored.data.profile,{});
    expect((await repo.pull()).profile?.planHistory).toEqual(saved.planHistory);
    expect(readDiaryCheckpoint(checkpoint,'cloud:other',empty,{days:[],profile:false}).data).toEqual(empty);
  });
  it('paginates history beyond a single 500-row page',async()=>{
    const {supabaseRepo}=await import('./cloud');
    const saved=first(),row=saved.planHistory![0];
    const history:PlanSnapshot[]=Array.from({length:503},(_,i)=>({...row,id:'qa-'+String(i).padStart(4,'0'),savedAt:1000+i}));
    const repo=supabaseRepo('owner');
    await repo.pushProfile({...saved,planHistory:history},{});
    expect((await repo.pull()).profile?.planHistory).toEqual(history);
  });
  it('feature disabled never reads/writes ledger or leaks it to shared profile',async()=>{
    vi.stubEnv('EXPO_PUBLIC_PLAN_HISTORY','0');
    const {supabaseRepo}=await import('./cloud');
    const repo=supabaseRepo('owner');
    await repo.pushProfile(first(),{});
    expect((await repo.pull()).profile?.planHistory).toBeUndefined();
    expect(backend.ledgerCalls).toBe(0);
    expect(backend.profiles.get('owner')?.data).not.toHaveProperty('planHistory');
  });
});
