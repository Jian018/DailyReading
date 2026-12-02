import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DockingError, publicArticle, gradeQuiz, scheduleVocabulary, assertSafeUpload } from '../lib/docking-model.js';
import { retrieveEvidence, answerTutor } from '../lib/docking-ai.js';
import { mergeGenerated } from '../lib/docking-generation.js';
import handler from '../api/docking.js';
import { claimLocalJob, finishLocalJob, storeFor } from '../lib/docking-store.js';

// Synthetic fixtures are test data only and never shipped as learning content.
const owner='11111111-1111-4111-8111-111111111111';
const outsider='22222222-2222-4222-8222-222222222222';
const fixture=()=>({id:'test-v1',article_id:'test-article',parent_id:null,status:'needs_verification',created_at:'2026-12-02T00:00:00Z',data:{
 title:'Synthetic test article',source_ids:['test-source'],term_ids:['test-term'],variants:Object.fromEntries(['B1','B2','C1','Professional'].map(level=>[level,[{id:'p1',en:'Test rudder evidence.',cn:'测试来源。',source_ids:['test-source'],image_ids:['test-image']}]])),
 quizzes:[{id:'q1',type:'choice',question:'Synthetic choice?',options:['Right','Wrong'],answer:0,critical:true,topic:'test',source_ids:['test-source'],explanation_en:'Test explanation.',explanation_cn:'测试解释。',incorrect_explanations:{1:'Incorrect test choice.'}},{id:'q2',type:'blank',question:'Synthetic blank?',options:[],answer:'evidence',accepted_answers:['evidence'],critical:false,topic:'test',source_ids:['test-source'],explanation_en:'Test explanation.',explanation_cn:'测试解释。'}]}});

async function invoke({method='GET',action='bootstrap',body={},cookie='scrollmind_journal_access=owner-token',origin='http://localhost:4173',query={}}={}){
 const result={headers:{}};
 const url='/api/docking?'+new URLSearchParams({action,...query});
 await handler({method,url,body:{action,...body},headers:{cookie,origin,host:'localhost:4173'}},{setHeader(name,value){result.headers[name]=value;},status(code){result.status=code;},send(payload){result.body=Buffer.isBuffer(payload)?payload:JSON.parse(payload);}});
 return result;
}

test('quiz answer keys remain server-only until a complete attempt is graded',()=>{
 const version=fixture();const visible=publicArticle(version);
 for(const question of visible.data.quizzes)for(const key of ['answer','accepted_answers','explanation_en','explanation_cn','incorrect_explanations'])assert.equal(Object.hasOwn(question,key),false,key);
 assert.equal(version.data.quizzes[0].answer,0,'sanitising never mutates the server version');
 assert.throws(()=>gradeQuiz(version.data,[0]),{status:400});
 assert.equal(gradeQuiz(version.data,[0,'Evidence.']).passed,true);
 const failure=gradeQuiz(version.data,[1,'evidence']);assert.equal(failure.critical_error,true);assert.equal(failure.passed,false);
 assert.throws(()=>gradeQuiz(version.data,[8,'evidence']),{status:400});
});
test('vocabulary review schedules real due dates and distinguishes difficult from learned',()=>{
 const now=new Date('2026-12-02T00:00:00Z');
 const first=scheduleVocabulary({},'good',now);assert.equal(first.interval_days,1);
 assert.equal(scheduleVocabulary(first,'good',now).interval_days,3);
 assert.equal(scheduleVocabulary(first,'again',now).due_at,'2026-12-02T00:10:00.000Z');
 assert.equal(scheduleVocabulary(first,'hard',now).status,'difficult');
 assert.equal(scheduleVocabulary(first,'learned',now).status,'learned');
 assert.throws(()=>scheduleVocabulary({},'made-up',now),{status:400});
});
test('upload validation rejects active files, traversal names, mismatched MIME and excessive size',()=>{
 assert.equal(assertSafeUpload('source.zip','application/zip',100),'.zip');
 for(const args of [['../source.jpg','image/jpeg',100],['script.svg','image/svg+xml',100],['photo.jpg','text/html',100],['x.pdf','application/pdf',300*1024*1024],['source.zip','application/zip',0]])assert.throws(()=>assertSafeUpload(...args),{status:400});
});
test('retrieval returns only supplied source IDs and refuses unsupported tutor references',async()=>{
 const source={id:'source-rudder',kind:'source',title:'Test source',data:{text:'The rudder bearing and pintle are identified in this test excerpt.',pages:[1],verification:'test fixture'}};
 const evidence=retrieveEvidence('Explain rudder bearing',[source]);assert.equal(evidence[0].id,'source-rudder');
 assert.equal(retrieveEvidence('什么是舵杆？',[source,{kind:'term',title:'rudder stock',data:{cn:'舵杆'}}])[0].id,'source-rudder');
 assert.equal((await answerTutor('No evidence',[],{})).evidence_type,'insufficient_evidence');
 const oldFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='test-only';
 globalThis.fetch=async()=>({ok:true,json:async()=>({status:'completed',output_text:JSON.stringify({answer_en:'test',answer_cn:'测试',source_ids:['fabricated-source'],limitations:[],evidence_type:'source_based_explanation'})})});
 try{await assert.rejects(answerTutor('Test',evidence,{level:'B2'}),{status:502});}
 finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});

test('selected tutor image is sent as image input with retrieved evidence and storage disabled',async()=>{
 const oldFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='test-only';let request;
 globalThis.fetch=async(url,options)=>{request=JSON.parse(options.body);return {ok:true,json:async()=>({status:'completed',output_text:JSON.stringify({answer_en:'Test explanation.',answer_cn:'测试说明。',source_ids:['test-source'],limitations:[],evidence_type:'source_based_explanation'})})};};
 try{
  await answerTutor('Explain this image',[{id:'test-source',text:'Synthetic evidence'}],{level:'B2'},{mime:'image/jpeg',bytes:Buffer.from('synthetic-test-image')});
  assert.equal(request.store,false);assert.equal(request.input[1].content[1].type,'input_image');assert.match(request.input[1].content[1].image_url,/^data:image\/jpeg;base64,/);assert.match(request.input[1].content[0].text,/test-source/);
 }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});
test('partial regeneration preserves other levels and old versions',()=>{
 const previous=fixture();const generated=structuredClone(previous.data);generated.variants.B2[0].en='Updated B2 test.';generated.variants.B1[0].en='Unwanted B1 modification.';
 const updated=mergeGenerated(previous,generated,{scope:'level',level:'B2'});
 assert.equal(updated.variants.B2[0].en,'Updated B2 test.');assert.equal(updated.variants.B1[0].en,'Test rudder evidence.');assert.equal(previous.data.variants.B2[0].en,'Test rudder evidence.');
});

test('private API membership, source protection, learning records, version review and persistent jobs',async t=>{
 const root=await mkdtemp(join(tmpdir(),'scrollmind-marine-test-'));const oldEnv={...process.env},oldFetch=globalThis.fetch;
 await mkdir(join(root,'pages'));
 const original={content:[{id:'test-source',kind:'source',title:'Synthetic private source',module_id:'module-test',position:1,data:{text:'PRIVATE TEST SOURCE: rudder bearing evidence.',pages:[1]}},{id:'test-article',kind:'article',title:'Synthetic test article',module_id:'module-test',position:1,data:{source_ids:['test-source']}},{id:'test-term',kind:'term',title:'evidence',module_id:'module-test',position:1,data:{cn:'依据',category:'general'}}],assets:[{id:'test-image',source_id:'test-source',title:'Test image',object_key:'pages/test.jpg',mime:'image/jpeg'}],versions:[fixture()]};
 await writeFile(join(root,'library.json'),JSON.stringify(original));await writeFile(join(root,'pages/test.jpg'),'PRIVATE_IMAGE_TEST_BYTES');
 Object.assign(process.env,{DOCKING_LOCAL_DATA_DIR:root,DOCKING_LOCAL_OWNER_ID:owner,SUPABASE_URL:'https://marine-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'});delete process.env.VERCEL;
 globalThis.fetch=async(url,options)=>{
  assert.ok(url.endsWith('/auth/v1/user'));
  return {ok:true,json:async()=>({id:options.headers.Authorization==='Bearer owner-token'?owner:outsider,email:'test@example.com'})};
 };
 try{
  await t.test('anonymous and authenticated non-members cannot fetch any private content',async()=>{
   for(const action of ['bootstrap','source','asset','article','export']){
    assert.equal((await invoke({action,cookie:'',query:{id:'test-source'}})).status,401);
    const denied=await invoke({action,cookie:'scrollmind_journal_access=outsider-token',query:{id:'test-source'}});assert.equal(denied.status,403);assert.ok(!JSON.stringify(denied.body).includes('PRIVATE'));
   }
  });
  await t.test('authorised bootstrap excludes OCR text and storage paths',async()=>{
   const result=await invoke();assert.equal(result.status,200);assert.ok(!JSON.stringify(result.body).includes('PRIVATE TEST SOURCE'));assert.equal(result.body.assets[0].object_key,undefined);
   assert.match(result.headers['X-Robots-Tag'],/noindex/);assert.equal(result.headers['Cache-Control'],'no-store');
   assert.match((await invoke({action:'source',query:{id:'test-source'}})).body.source.data.text,/PRIVATE TEST SOURCE/);
   const asset=await invoke({action:'asset',query:{id:'test-image'}});assert.equal(asset.body.toString(),'PRIVATE_IMAGE_TEST_BYTES');assert.equal(asset.headers['Content-Type'],'image/jpeg');
  });
  await t.test('article response strips nested answer keys; server quiz persists real grading',async()=>{
   const result=await invoke({action:'article',query:{id:'test-article'}});assert.equal(result.status,200);assert.equal(result.body.version.data.quizzes[0].answer,undefined);
   const quiz=await invoke({method:'POST',action:'quiz',body:{article_id:'test-article',version_id:'test-v1',answers:[0,'evidence']}});assert.equal(quiz.body.attempt.score,100);assert.equal(quiz.body.attempt.user_id,owner);
   assert.equal((await invoke()).body.attempts.length,1);
  });
  await t.test('viewing never marks learning complete; records persist and use authenticated owner',async()=>{
   assert.equal((await invoke()).body.records.length,0);
   const progress=await invoke({method:'POST',action:'record',body:{kind:'progress',key:'test-article',user_id:outsider,data:{position:.3,level:'B2',seconds_delta:10,completed:true}}});
   assert.equal(progress.body.record.user_id,owner);assert.equal(progress.body.record.data.completed,false);
   const done=await invoke({method:'POST',action:'record',body:{kind:'progress',key:'test-article',data:{position:1,level:'B2',seconds_delta:5,completed:true}}});assert.equal(done.body.record.data.seconds,15);assert.equal(done.body.record.data.completed,true);
   const saved=await invoke({method:'POST',action:'record',body:{kind:'vocabulary',key:'test-term',data:{}}});assert.equal(saved.status,200);
   const reviewed=await invoke({method:'POST',action:'record',body:{kind:'vocabulary',key:'test-term',data:{},rating:'hard'}});assert.equal(reviewed.body.record.data.status,'difficult');
   assert.equal((await invoke({method:'POST',action:'record',body:{kind:'progress',key:'test-article',data:{position:9,level:'B2'}}})).status,400);
  });
  await t.test('mutations reject cross-origin requests before performing writes',async()=>{
   assert.equal((await invoke({method:'POST',action:'quiz',origin:'https://evil.example'})).status,403);
  });
  await t.test('draft publication requires explicit review and preserves prior version content',async()=>{
   assert.equal((await invoke({method:'POST',action:'status',body:{article_id:'test-article',version_id:'test-v1',status:'published'}})).status,409);
   assert.equal((await invoke({method:'POST',action:'status',body:{article_id:'test-article',version_id:'test-v1',status:'reviewed'}})).status,200);
   assert.equal((await invoke({method:'POST',action:'status',body:{article_id:'test-article',version_id:'test-v1',status:'published'}})).status,200);
   const edited=await invoke({method:'POST',action:'save-version',body:{article_id:'test-article',version_id:'test-v1',title:'Edited synthetic test',level:'B2',paragraphs:[{en:'New test paragraph.',cn:'新的测试段落。'}]}});assert.equal(edited.status,201);assert.equal(edited.body.version.status,'needs_verification');
   const disk=JSON.parse(await readFile(join(root,'library.json'),'utf8'));assert.equal(disk.versions[0].data.variants.B2[0].en,'Test rudder evidence.');assert.equal(disk.versions.length,2);
  });
  await t.test('generation queues persist, deduplicate and recover through a bounded worker lease',async()=>{
   const body={article_id:'test-article',scope:'article',level:'B2'};
   const queued=await invoke({method:'POST',action:'queue-generation',body});assert.equal(queued.status,202);
   assert.equal((await invoke({method:'POST',action:'queue-generation',body})).status,409);
   const job=await claimLocalJob();assert.equal(job.id,queued.body.job.id);assert.equal(job.status,'running');assert.equal(await claimLocalJob(),null);
   assert.equal(await finishLocalJob(job,'needs_review',{summary:'Synthetic test result'}),true);
   assert.equal((await invoke({action:'admin'})).body.jobs[0].status,'needs_review');
  });
  await t.test('new learning topics require real sources and remain separate from article versions',async()=>{
   assert.equal((await invoke({method:'POST',action:'save-module',body:{id:'module-test',title:'Synthetic module',description:'Test objective'}})).status,200);
   const body={title:'Synthetic source-led topic',objective:'Test learning objective',module_id:'module-test',source_ids:['fabricated-source']};
   assert.equal((await invoke({method:'POST',action:'save-topic',body})).status,400);
   const result=await invoke({method:'POST',action:'save-topic',body:{...body,source_ids:['test-source']}});assert.equal(result.status,201);
   assert.equal(result.body.topic.data.has_version,false);assert.equal((await invoke({action:'article',query:{id:result.body.topic.id}})).status,404);
   assert.equal((await invoke({method:'POST',action:'queue-generation',body:{article_id:result.body.topic.id,scope:'article',level:'B2'}})).status,202);
  });
  await t.test('local backend is never enabled on Vercel',async()=>{
   process.env.VERCEL='1';let attemptedRemote=false;globalThis.fetch=async(url)=>{if(url.includes('/rest/v1/'))attemptedRemote=true;throw new Error('Synthetic remote boundary test');};
   const result=await invoke();assert.equal(result.status,503);assert.ok(!JSON.stringify(result.body).includes('PRIVATE'));
   delete process.env.VERCEL;
  });
 }finally{
  globalThis.fetch=oldFetch;for(const key of Object.keys(process.env))if(!(key in oldEnv))delete process.env[key];Object.assign(process.env,oldEnv);
  await rm(root,{recursive:true,force:true});
 }
});

test('public homepage stays unchanged and private routes have refresh/noindex configuration',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');assert.ok(!html.includes('/docking'));assert.ok(!html.includes('ScrollMind Marine'));
 const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));assert.ok(config.rewrites.some(rule=>rule.source==='/docking/:path*'));
 assert.ok(config.headers.some(rule=>rule.source==='/docking'&&rule.headers.some(header=>header.key==='X-Robots-Tag'&&header.value.includes('noindex'))));
});
