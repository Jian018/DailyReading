// Optional isolated PostgreSQL test. Set PGLITE_MODULE_PATH to an installed PGlite index.js.
// PGlite is a test tool only; the application has no runtime dependency on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

test('PostgreSQL migration, RLS, owner writes, history, optimistic concurrency and review quota', { skip: !process.env.PGLITE_MODULE_PATH }, async () => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE_PATH).href);
  const pg = new PGlite();
  const alice = '11111111-1111-4111-8111-111111111111';
  const bob = '22222222-2222-4222-8222-222222222222';
  const rpc = async (sql, args = []) => (await pg.query(sql, args)).rows[0].result;
  const asUser = async id => { await pg.exec('reset role'); await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [id]); await pg.exec('set role authenticated'); };
  try {
    await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon, service_role;
      grant execute on function auth.uid() to authenticated, anon, service_role;
      insert into auth.users values ('${alice}'), ('${bob}');`);
    const migration = await readFile(new URL('../supabase/migrations/20261130_english_journal.sql', import.meta.url), 'utf8');
    await pg.exec(migration);
    await pg.exec(migration); // Reapplying must not destroy private records or fail.
    await asUser(alice);
    let saved = await rpc('select public.journal_save($1::date,$2::text,$3::smallint,$4::timestamptz) as result', ['2026-11-30', "I'm learning English.", 4, null]);
    assert.equal(saved.user_id, alice); assert.equal(saved.word_count, 3);
    const aliceId = saved.id;
    const version = saved.updated_at;
    assert.equal(await rpc('select public.journal_save($1::date,$2::text,$3::smallint,$4::timestamptz) as result', ['2026-11-30', 'Overwrite', null, null]), null);
    await assert.rejects(pg.exec(`update public.journal_entries set original_text = 'bypass concurrency'`), /permission denied/);
    await assert.rejects(pg.exec(`select public.journal_claim_review('${alice}','${aliceId}','${version}',5)`), /permission denied/);
    await asUser(bob);
    assert.equal((await pg.query('select * from public.journal_entries')).rows.length, 0, 'RLS hides another user’s writing');
    assert.equal(await rpc('select public.journal_delete($1::date,$2::timestamptz) as result', ['2026-11-30', version]), false);
    const bobs = await rpc('select public.journal_save($1::date,$2::text,$3::smallint,null) as result', ['2026-11-30', 'My private day.', null]);
    assert.equal(bobs.user_id, bob); assert.notEqual(bobs.id, aliceId);
    await rpc('select public.journal_save($1::date,$2::text,$3::smallint,null) as result', ['2026-11-29', '\n\t  ', null]);
    const history = await rpc("select public.journal_history('',0,'2026-11-01') as result");
    assert.equal(history.stats.journals, 1); assert.equal(history.stats.words, 3); assert.equal(history.entries[0].id, bobs.id);
    assert.deepEqual(history.calendar_dates, ['2026-11-30']);
    await pg.exec('reset role; set role anon');
    await assert.rejects(pg.exec('select * from public.journal_entries'), /permission denied/);
    await assert.rejects(pg.exec("select public.journal_history('',0,'2026-11-01')"), /permission denied/);
    await pg.exec('reset role; set role service_role');
    let claim = await rpc('select public.journal_claim_review($1,$2,$3,5) as result', [alice, aliceId, version]);
    assert.equal(claim.action, 'claimed');
    assert.equal((await rpc('select public.journal_claim_review($1,$2,$3,5) as result', [alice, aliceId, version])).action, 'busy');
    const feedback = { journal_title: 'Learning', corrected_text: "I'm learning English.", natural_text: "I'm learning English.", grammar_corrections: [] };
    const reviewed = await rpc('select public.journal_finish_review($1,$2,$3,$4,$5) as result', [alice, aliceId, claim.attempt_id, version, feedback]);
    assert.equal(reviewed.review_status, 'reviewed'); assert.equal(reviewed.original_text, "I'm learning English.");
    await rpc('select public.journal_release_review($1,$2) as result', [alice, claim.attempt_id]);
    await asUser(alice);
    saved = await rpc('select public.journal_save($1::date,$2::text,$3::smallint,$4::timestamptz) as result', ['2026-11-30', 'I wrote again.', 3, reviewed.updated_at]);
    assert.equal(saved.ai_feedback, null); assert.equal(saved.review_status, 'draft'); assert.equal(saved.correction_count, 0);
    await pg.exec('reset role; set role service_role');
    claim = await rpc('select public.journal_claim_review($1,$2,$3,5) as result', [alice, aliceId, saved.updated_at]);
    await asUser(alice);
    const newer = await rpc('select public.journal_save($1::date,$2::text,$3::smallint,$4::timestamptz) as result', ['2026-11-30', 'My newest writing.', null, saved.updated_at]);
    await pg.exec('reset role; set role service_role');
    assert.equal(await rpc('select public.journal_finish_review($1,$2,$3,$4,$5) as result', [alice, aliceId, claim.attempt_id, saved.updated_at, feedback]), null, 'a delayed AI response cannot overwrite newer writing');
    await rpc('select public.journal_release_review($1,$2) as result', [alice, claim.attempt_id]);
    for (let count = 2; count < 5; count++) {
      const attempt = await rpc('select public.journal_claim_review($1,$2,$3,5) as result', [alice, aliceId, newer.updated_at]);
      assert.equal(attempt.action, 'claimed'); await rpc('select public.journal_release_review($1,$2) as result', [alice, attempt.attempt_id]);
    }
    assert.equal((await rpc('select public.journal_claim_review($1,$2,$3,5) as result', [alice, aliceId, newer.updated_at])).action, 'limit');
    await asUser(alice);
    assert.ok(await rpc('select public.journal_delete($1,$2) as result', ['2026-11-30', newer.updated_at]));
    const recreated = await rpc('select public.journal_save($1::date,$2::text,$3::smallint,null) as result', ['2026-11-30', 'New entry.', null]);
    await pg.exec('reset role; set role service_role');
    assert.equal((await rpc('select public.journal_claim_review($1,$2,$3,5) as result', [alice, recreated.id, recreated.updated_at])).action, 'limit', 'deleting entries never resets review costs');
    await pg.exec('reset role');
    await pg.exec(`update public.journal_review_attempts set created_at = now() - interval '25 hours' where user_id = '${alice}'`);
    await pg.exec('set role service_role');
    assert.equal((await rpc('select public.journal_claim_review($1,$2,$3,5) as result', [alice, recreated.id, recreated.updated_at])).action, 'claimed');
  } finally { await pg.close(); }
});
