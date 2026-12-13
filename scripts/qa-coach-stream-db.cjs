// Run with @electric-sql/pglite available on NODE_PATH. Uses synthetic data only.
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const db = new PGlite();
  const ids = Array.from({ length: 4 }, (_, i) => '10000000-0000-0000-0000-00000000000' + i);
  const [coach, client, other, unrelated] = ids;
  const before = '2026-12-01T15:00:00Z';
  const after = '2026-12-12T15:00:00Z';
  const signIn = async (id, role = 'authenticated') => {
    await db.exec('reset role; set role ' + role);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  };
  const send = (a, b, link, value) => db.query(
    'insert into coach_stream_messages(curator_id, client_id, linked_at, text) values ($1,$2,$3,$4) returning sender_id',
    [a,b,link,value],
  );
  const read = async () => (await db.query('select text from coach_stream_messages order by text')).rows.map(r => r.text);
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true), '')::uuid $$;
      grant usage on schema auth to authenticated;
    `);
    const migrations = path.join(__dirname, '../supabase/migrations');
    // pgcrypto is not distributed with this local WASM profile; UUID generation is built in.
    await db.exec(fs.readFileSync(path.join(migrations, '0001_init.sql'), 'utf8')
      .replace('create extension if not exists pgcrypto;', ''));
    await db.exec(`alter table curator_links add column diary_from date, add column ended_at timestamptz;
      grant select on curator_links, day_comments, day_entries to authenticated;
    `);
    await db.exec(fs.readFileSync(path.join(migrations, '0017_client_comment_replies.sql'), 'utf8'));
    const migration = fs.readdirSync(migrations).find(f => f.endsWith('_coach_stream_messages.sql'));
    await db.exec(fs.readFileSync(path.join(migrations, migration), 'utf8'));
    const archive = fs.readdirSync(migrations).find(f => f.endsWith('_coach_stream_read_only_archive.sql'));
    await db.exec(fs.readFileSync(path.join(migrations, archive), 'utf8'));
    for (const id of ids) await db.query('insert into auth.users(id) values ($1)', [id]);
    for (const [id, name] of [[coach, 'one'], [other, 'two']]) {
      await db.query('insert into curators(id, name, invite_code) values ($1,$2,$2)', [id,name]);
    }
    await db.query('insert into curator_links(curator_id,client_id,created_at) values ($1,$2,$3), ($1,$4,$3)',
      [coach,client,before,unrelated]);
    await db.query("insert into day_comments(id,client_id,curator_id,date,text,created_at) values (100,$1,$2,'2026-12-02','Linked report','2026-12-02T15:00:00Z')",[client,coach]);
    await db.query("insert into client_comment_replies(comment_id,text) values (100,'Old linked reply')");
    await db.query("insert into day_entries(user_id,date,data) values ($1,'2026-12-02','{}'::jsonb)",[client]);
    await signIn(client);
    assert.equal((await send(coach,client,before,'A client message')).rows[0].sender_id, client);
    await assert.rejects(send(coach,client,after,'Wrong relationship'));
    await assert.rejects(send(coach,client,before,' \n '));
    await signIn(coach);
    assert.equal((await send(coach,client,before,'B coach message')).rows[0].sender_id, coach);
    await send(coach,unrelated,before,'C for someone else');
    await signIn(client);
    assert.deepEqual(await read(), ['A client message', 'B coach message']);
    await assert.rejects(db.query('insert into coach_stream_messages(curator_id,client_id,linked_at,text,sender_id) values($1,$2,$3,$4,$1)',
      [coach,client,before,'Forbidden sender override']));
    await assert.rejects(db.query("update coach_stream_messages set text = 'Edit'"));
    await signIn(other);
    assert.deepEqual(await read(), []);
    await assert.rejects(send(coach,client,before,'Unlinked curator'));
    await signIn('', 'anon');
    await assert.rejects(read());
    await db.exec('reset role; update curator_links set status = \'revoked\'');
    for (const party of [coach,client]) {
      await signIn(party);
      assert.deepEqual(await read(), party === coach ? ['A client message','B coach message','C for someone else'] : ['A client message','B coach message']);
      const archived = (await db.query('select client_id, peer_name from coach_stream_archived_peers($1)',[party === coach])).rows;
      assert(archived.some(x => x.client_id === client));
      if(party === client) assert.deepEqual(archived,[{client_id:client,peer_name:'one'}]);
      assert.equal((await db.query('select text from client_comment_replies where comment_id=100')).rows[0].text,'Old linked reply');
      await assert.rejects(send(coach,client,before,'After unlink'));
      await assert.rejects(db.query("insert into client_comment_replies(comment_id,text) values (100,'After unlink')"));
      if (party === coach) assert.equal((await db.query('select date from day_entries where user_id=$1',[client])).rows.length,0,'archive grants report access');
    }
    await db.exec('reset role');
    await db.query("update curator_links set status='active', created_at=$1 where client_id=$2", [after,client]);
    await signIn(other);
    assert.deepEqual(await read(), []);
    assert.deepEqual((await db.query('select * from coach_stream_archived_peers(false)')).rows,[]);
    assert.deepEqual((await db.query('select * from coach_stream_archived_peers(true)')).rows,[]);
    await signIn(client);
    assert.deepEqual(await read(), ['A client message','B coach message']);
    assert.deepEqual((await db.query('select * from coach_stream_archived_peers(false)')).rows,[]);
    await assert.rejects(send(coach,client,before,'Old link'));
    await send(coach,client,after,'New meeting');
    assert.deepEqual(await read(), ['A client message','B coach message','New meeting']);
    console.log('Coach stream archive: both participants retain read access after unlink; unrelated accounts blocked; no write or diary access; same pair resumes securely');
  } finally { await db.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
