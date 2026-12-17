// Synthetic in-memory PostgreSQL. Run from repo root with @electric-sql/pglite on NODE_PATH.
const {PGlite}=require('@electric-sql/pglite'), assert=require('node:assert/strict'), fs=require('node:fs');
const dir=process.cwd()+'/supabase/migrations', sql=k=>fs.readFileSync(dir+'/'+fs.readdirSync(dir).find(x=>x.endsWith(k+'.sql')),'utf8');
const ids=['client','coach','stranger'].map((_,i)=>'80000000-0000-0000-0000-00000000000'+i), [user,coach,other]=ids;
const db=new PGlite(), q=async(s,a=[]) => (await db.query(s,a)).rows, as=async id=>{await db.exec('reset role; set role authenticated'); await q("select set_config('qa.uid',$1,false)",[id]);};
const owner=async d=>(await q('select data from day_entries where date=$1',[d]))[0]?.data;
const proj=async()=>{ const a=(await q('select * from curator_clients_snapshot(null)'))[0]?.days;
 const b=(await q("select curator_dashboard_delta('{}',$1) p",[user]))[0].p[0]?.days; assert.deepEqual(a,b); return a; };
(async()=>{
 try {
 await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select current_setting('qa.uid')::uuid$$; grant usage on schema auth to authenticated;
 ${sql('0001_init').replace('create extension if not exists pgcrypto;','')}
 alter table curator_links add column diary_from date; alter table day_comments add column notified_at timestamptz;
 grant select,update on profiles,day_entries to authenticated;
 ${sql('0015_coach_web_push')}
 ${sql('_p2_reads').split('-- A diary badge')[0]}
 ${sql('_without_food_report_projection')}
 ${sql('_guard_tracking_preference')}
 insert into auth.users values ('${user}'),('${coach}'),('${other}');
 insert into curators(id,name,invite_code) values ('${coach}','Coach','QA');
 insert into curator_links(curator_id,client_id,created_at,diary_from,share) values
 ('${coach}','${user}',now()-interval '10 minutes','2026-12-15','{"food":true,"photos":true,"measurements":true,"workouts":true}');
 insert into profiles(id,data) values ('${user}','{"notify":{"diary":{"on":true}}}');
 `);
 const date='2026-12-17', old='2026-12-16', at=Date.now();
 const day={kcal:2000,protein:100,fat:60,carbs:240,steps:7450,weight:71,photoMeals:[{id:'synthetic'}],reportSentAt:at-50,reportNutrition:{sentAt:at-50,targets:{kcal:2100,protein:110,fat:60,carbs:250}}};
 for (const d of [date,old]) await q('insert into day_entries(user_id,date,data) values ($1,$2,$3)',[user,d,day]);
 await as(user); assert.deepEqual(await q('select * from set_diary_tracking($1,$2)',['withoutFood',0]),[{mode:'withoutFood',revision:1}]);
 await as(user); assert.deepEqual(await owner(date),day); assert.deepEqual(await owner(old),day);
 assert.deepEqual(await q('select * from set_diary_tracking($1,$2)',['withFood',0]),[]);
 const fresh=(await q('select data from profiles'))[0].data;
 assert.deepEqual(fresh,{trackingMode:'withoutFood',trackingModeRevision:1,notify:{diary:{on:true}}});
 // Another device updates a different field using a pre-feature, full-document write.
 for(const stale of [
  {notify:{diary:{on:true}},layoutMode:'wide'},
  {notify:{diary:{on:true}},trackingMode:'withFood',trackingModeRevision:1},
  {notify:{diary:{on:true}},trackingMode:'withFood',trackingModeRevision:999},
 ]) {
  const saved=(await q('update profiles set data=$1 returning data',[stale]))[0].data;
  assert.equal(saved.trackingMode,'withoutFood');
  assert.equal(saved.trackingModeRevision,1);
  if(stale.layoutMode) assert.equal(saved.layoutMode,stale.layoutMode);
 }
 const next={...day,reportSentAt:at,reportNutrition:{sentAt:at,withoutFood:true,targets:null}};
 await q('update day_entries set data=$1 where date=$2',[next,date]);
 await db.exec('reset role');
 assert.deepEqual((await q('select kind,recipient_id,report_ms from coach_push_events order by report_ms desc limit 1'))[0],{kind:'report',recipient_id:coach,report_ms:String(at)});
 await as(coach); assert.deepEqual(await q('select * from set_diary_tracking($1,$2)',['withFood',1]),[]);
 assert.equal(await owner(date),undefined); let data=await proj();
 assert.equal(data[old].kcal,day.kcal); assert.equal(data[date].steps,day.steps); assert.equal(data[date].weight,day.weight);
 for(const key of ['kcal','protein','fat','carbs','kcalManual','photoMeals']) assert.ok(!(key in data[date]));
 assert.deepEqual(data[date].reportNutrition,next.reportNutrition);
 await as(other); assert.equal(await proj(),undefined);
 await as(user); assert.deepEqual(await q('select * from set_diary_tracking($1,$2)',['withFood',1]),[{mode:'withFood',revision:2}]);
 await as(user); assert.deepEqual(await owner(date),next);
 assert.equal((await q('select data from profiles'))[0].data.trackingMode,'withFood');
 await as(coach); assert.equal((await proj())[date].kcal,undefined);
 await as(user); await q('update day_entries set data=$1 where date=$2',[{...day,reportSentAt:at+1,reportNutrition:{...day.reportNutrition,sentAt:at+1}},date]);
 await as(coach); assert.equal((await proj())[date].kcal,day.kcal);
 console.log('Synthetic profile preservation, curator projections, outbox, private rows and re-send passed');
 } finally {await db.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
