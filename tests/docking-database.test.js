import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
test('Marine SQL isolates members, editors, personal progress, private storage and AI spending',{skip:!process.env.PGLITE_MODULE_PATH},async()=>{
 const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE_PATH).href);const pg=new PGlite();
 const editor='11111111-1111-4111-8111-111111111111',learner='22222222-2222-4222-8222-222222222222',outsider='33333333-3333-4333-8333-333333333333';
 const as=async(id,role='authenticated')=>{await pg.exec('reset role');await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await pg.exec(`set role ${role}`);};
 const one=async(sql,params=[])=>Object.values((await pg.query(sql,params)).rows[0])[0];
 try{
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;insert into auth.users values('${editor}'),('${learner}'),('${outsider}');
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated,anon,service_role;grant select,insert on storage.objects to authenticated;`);
  const migration=await readFile(new URL('../supabase/migrations/20261202_marine_docking.sql',import.meta.url),'utf8');await pg.exec(migration);await pg.exec(migration);
  await pg.exec(`insert into public.docking_members(user_id,role) values('${editor}','editor'),('${learner}','learner');insert into public.docking_content(id,kind,title) values('test-source','source','Synthetic private source'),('test-article','article','Synthetic test article');insert into public.docking_versions(id,article_id,status,data) values('test-v1','test-article','needs_verification','{"quizzes":[{"question":"Test?","answer":1,"accepted_answers":["test"],"explanation_en":"Secret test explanation"}]}');insert into storage.objects(bucket_id,name) values('docking-private','test.jpg');`);
  assert.equal(await one("select public from storage.buckets where id='docking-private'"),false);
  await as(outsider);assert.equal((await pg.query('select * from public.docking_readings')).rows.length,0);assert.equal((await pg.query('select * from public.docking_content')).rows.length,0);assert.equal((await pg.query('select * from storage.objects')).rows.length,0);
  await assert.rejects(pg.exec("select public.docking_save_record('bookmark','test-article','{}',false)"),/membership required/);
  await as(learner);assert.equal((await pg.query('select * from public.docking_content')).rows.length,2);assert.equal((await pg.query('select * from public.docking_versions')).rows.length,0);assert.equal((await pg.query('select * from storage.objects')).rows.length,1);
  await assert.rejects(pg.exec("insert into public.docking_content(id,kind,title) values('bad','source','Bad')"),/row-level security/);
  await assert.rejects(pg.exec("insert into storage.objects(bucket_id,name) values('docking-private','unauthorised.jpg')"),/row-level security/);
  await assert.rejects(pg.exec(`insert into public.docking_members values('${outsider}','editor',now())`),/permission denied/);
  await as(editor);await assert.rejects(pg.exec("update public.docking_versions set status='published' where id='test-v1'"),/review transition/);
  await pg.exec("update public.docking_versions set status='reviewed' where id='test-v1';update public.docking_versions set status='published' where id='test-v1';");
  await assert.rejects(pg.exec("update public.docking_versions set data='{\"changed\":true}' where id='test-v1'"),/immutable/);
  await as(learner);assert.equal((await pg.query('select * from public.docking_versions')).rows.length,0);const reading=(await pg.query('select * from public.docking_readings')).rows[0];assert.equal(reading.data.quizzes[0].question,'Test?');assert.equal(reading.data.quizzes[0].answer,undefined);assert.equal(reading.data.quizzes[0].explanation_en,undefined);await assert.rejects(pg.exec("insert into public.docking_attempts(user_id,article_id,version_id,score,passed,results) values('22222222-2222-4222-8222-222222222222','test-article','test-v1',100,true,'[]')"),/permission denied/);
  const result=await one("select public.docking_save_record('progress','test-article',$1,false)",[JSON.stringify({position:.3,seconds_delta:10,completed:true})]);assert.equal(result.data.completed,false);
  const completed=await one("select public.docking_save_record('progress','test-article',$1,false)",[JSON.stringify({position:1,seconds_delta:5,completed:true})]);assert.equal(completed.data.seconds,15);assert.equal(completed.data.completed,true);
  await as(editor);assert.equal((await pg.query('select * from public.docking_records')).rows.length,0,'an editor cannot read another member’s private learning history');
  await as(learner);for(let i=0;i<10;i++)assert.equal(await one("select public.docking_claim_ai('tutor')"),true);assert.equal(await one("select public.docking_claim_ai('tutor')"),false);
  assert.equal(await one("select public.docking_claim_ai('generation')"),false,'learners cannot start bulk generation');
  await assert.rejects(pg.exec(`select public.docking_reserve_usage('${editor}','tutor')`),/permission denied/);
  await as(editor);await pg.query("insert into public.docking_jobs(user_id,kind,status,payload) values($1,'generate','queued','{}')",[editor]);
  await as(null,'service_role');const job=await one('select public.docking_worker_claim()');assert.equal(job.status,'running');assert.equal(await one('select public.docking_worker_claim()'),null);
  assert.equal(await one("select public.docking_worker_finish($1,$2,'needs_review','{}',null)",[job.id,job.lease_id]),true);
  assert.equal(await one("select public.docking_worker_finish($1,$2,'complete','{}',null)",[job.id,job.lease_id]),false);
  await as(null,'anon');await assert.rejects(pg.exec('select * from public.docking_content'),/permission denied/);
 }finally{await pg.close();}
});
