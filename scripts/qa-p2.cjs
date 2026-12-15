// Synthetic benchmark, offline only. Run with @electric-sql/pglite on NODE_PATH.
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir=path.resolve(__dirname,'../supabase/migrations');
const sql=name=>fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(f=>f.endsWith(name+'.sql'))),'utf8');
const coach='10000000-0000-0000-0000-000000000000';
const client='20000000-0000-0000-0000-000000000001';
const db=new PGlite();
const base=process.argv.includes('--base');
const query=async (q,args=[]) => (await db.query(q,args)).rows;
const delta=async (known={},selected=null)=> (await query('select public.curator_dashboard_delta($1,$2) as payload',[JSON.stringify(known),selected]))[0].payload;
const snapshot=()=>query('select * from public.curator_clients_snapshot(null)');
const known=rows=>Object.fromEntries(rows.map(r=>[r.client_id,r.tag]));
async function measure(n,label,fn){
 const times=[];let bytes;
 for(let pass=0;pass<4;pass++){
  const start=performance.now();
  const data=await fn();
  const body=JSON.stringify(data);
  bytes=Buffer.byteLength(body);
  if(pass) times.push(Math.round(performance.now()-start));
 }
 console.log(n,label,bytes,times.sort((a,b)=>a-b)[1]);
}
(async()=>{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('qa.uid')::uuid $$;
 grant usage on schema auth to authenticated;
 set qa.uid='${coach}';
 ${sql('0001_init').replace('create extension if not exists pgcrypto;','')}
 alter table curator_links add column diary_from date, add column ended_at timestamptz;
 grant select on curator_links, day_comments, day_entries to authenticated;
 ${sql('0017_client_comment_replies')}
 ${sql('_coach_stream_messages')}
 ${sql('_coach_stream_read_only_archive')}
 ${'create or replace function public.curator_clients_snapshot'+sql('_curator_security_plan_history_isolation').split('create or replace function public.curator_clients_snapshot')[1]}
 ${base?'':sql('_p2_reads')}
 insert into auth.users values ('${coach}');
 insert into curators(id,name,invite_code) values ('${coach}','Coach','QA');
 `);
 let prev=0;
 for(const n of [10,50,100]){
 await db.exec(`
 reset role;
 insert into auth.users select ('20000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid from generate_series(${prev+1},${n}) i;
 insert into curator_links(curator_id,client_id,created_at,diary_from)
 select '${coach}',id,'2026-01-01','2026-01-01' from auth.users where id<>'${coach}' on conflict do nothing;
 insert into day_entries(user_id,date,data)
 select client_id,date '2026-01-01'+i,jsonb_build_object('weight',82-i*0.03,'steps',6000+i,'kcal',2050,'protein',130,'carbs',220,'fat',72,'comment','Synthetic diary note','reportSentAt',1767300000000+i::bigint*86400000)
 from curator_links cross join generate_series(0,179) i where right(client_id::text,12)::int>${prev};
 analyze day_entries;
 set role authenticated;`);
 prev=n;
 if(base){await measure(n,'full',snapshot);continue;}
 const full=await snapshot(), list=await delta();
 assert.equal(list.length,n);
 assert.equal(Object.keys(list[0].days).length,180);
 assert.equal(list[0].days['2026-01-01'].comment,undefined);
 const cache=known(list);
 assert.deepEqual((await delta(cache,client)).find(r=>r.client_id===client).days,full.find(r=>r.client_id===client).days);
 assert((await delta(cache)).every(r=>!r.days));
 await measure(n,'list',()=>delta());
 await measure(n,'idle',()=>delta(cache));
 await measure(n,'open',()=>delta(cache,client));
 await measure(n,'badge',()=>query('select public.curator_report_index()'));
 }
 await db.exec(`reset role;
 insert into coach_stream_messages(curator_id,client_id,linked_at,sender_id,text,created_at)
 select '${coach}','${client}','2026-01-01','${coach}','Test message '||i,now()-interval '1 day'+i*interval '1 second' from generate_series(1,2000) i;
 set role authenticated;`);
 const read=async(count,tag=null)=>(await query('select public.coach_stream_window($1,$2,$3,$4,$5) as payload',[coach,client,'2026-01-01',count,tag]))[0].payload;
 if(base){
 for(const n of [0,400,2000]) await measure(n,'direct',()=>query('select id,sender_id,text,created_at from coach_stream_messages where curator_id=$1 and client_id=$2 order by created_at,id limit $3',[coach,client,n]));
 return;
 }
 const window=await read(40);
 assert.equal(window.messages.length,40);
 assert.equal(window.more,true);
 assert.equal((await read(80)).messages.length,80);
 assert.equal((await read(40,window.tag)).messages,undefined);
 await measure(2000,'window',()=>read(40));
 await measure(2000,'idle',()=>read(40,window.tag));
 await db.exec(`reset role;
 insert into day_comments(id,client_id,curator_id,date,text,created_at) values(100,'${client}','${coach}','2026-01-02','Comment','2026-01-02');
 insert into client_comment_replies(comment_id,text) values(100,'Late reply');
 set role authenticated;`);
 const next=await read(40,window.tag);
 assert.equal(next.messages.at(-1).parent,'c:100');
 const original=known(await delta());
 await db.exec(`reset role;delete from day_entries where user_id='${client}' and date='2026-01-02';set role authenticated;`);
 const changed=(await delta(original)).filter(r=>r.days);
 assert.equal(changed.length,1);
 assert.equal(Object.keys(changed[0].days).length,179);
 await db.exec(`reset role;update curator_links set share='{}',diary_from='2026-02-01' where client_id='${client}';set role authenticated;`);
 const privateDays=(await delta(original,client)).find(r=>r.client_id===client).days;
 assert.equal(privateDays['2026-01-01'],undefined);
 assert.equal(privateDays['2026-02-01'].weight,undefined);
 await db.exec(`reset role;update curator_links set status='revoked' where client_id='${client}';set role authenticated;`);
 assert.equal((await delta(original)).length,99);
 assert.equal(await read(40),null);
 await db.exec("reset role; set qa.uid='30000000-0000-0000-0000-000000000000';set role authenticated");
 assert.deepEqual(await delta(),[]);
 assert.equal(await read(40),null);
 console.log('PASS');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.close());
