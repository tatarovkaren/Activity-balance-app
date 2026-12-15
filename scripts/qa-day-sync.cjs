// Standalone synthetic PostgreSQL checks. No remote credentials.
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sql = name => fs.readFileSync(path.join(__dirname,'../supabase/migrations',name+'.sql'),'utf8');
(async () => {
  const db = new PGlite();
  const owner = '10000000-0000-0000-0000-000000000001';
  const other = '10000000-0000-0000-0000-000000000002';
  const date = '2026-12-01';
  const write = async (rows, id=owner) => (await db.query('select public.sync_diary_days($1,$2) as ack',[id,JSON.stringify(rows)])).rows[0].ack;
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select '${owner}'::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${owner}'),('${other}');
      ${sql('0001_init').replace('create extension if not exists pgcrypto;', '')}
      grant select,insert,update,delete on public.day_entries to authenticated;
      ${sql('20261215131411_sync_diary_days')}
      create table audit_events (id serial);
      create function public.record_sync() returns trigger language plpgsql security definer as $$ begin insert into public.audit_events default values; return new; end $$;
      create trigger record_sync after insert or update on day_entries for each row execute function record_sync();
      set role anon;`);
    await assert.rejects(write([]), /permission denied/);
    await db.exec('reset role; set role authenticated');
    const first={weight:80,steps:3000}, second={weight:79,steps:3000}, third={weight:79,steps:6000};
    const insert={date,prior:null,next:first};
    await assert.rejects(write([insert],other), /wrong_diary_owner/);
    assert.deepEqual(await write([insert]),{[date]:first});
    await write([{date,prior:first,next:second}]);
    await assert.rejects(write([{...insert,date:'2026-11-30'},{date,prior:first,next:null}]), /diary_changed/);
    assert.equal((await db.query('select * from day_entries')).rows.length,1);
    await write([{date,prior:second,next:third}]);
    await write([{date,prior:third,next:third}]);
    await write([{date,prior:third,next:null}]);
    assert.deepEqual(await write([{date,prior:null,next:null}]),{[date]:null});
    await db.exec('reset role');
    assert.equal((await db.query('select * from audit_events')).rows.length,3);
    console.log('PASS: owner, anon, stale delete, rollback, merge, no-op retry, deletion');
  } finally { await db.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
