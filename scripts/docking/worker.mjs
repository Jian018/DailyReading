// Bounded, resumable worker. Run explicitly; no browser request starts paid bulk work.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { db } from '../../lib/storage.js';
import { localEnabled, claimLocalJob, finishLocalJob, storeFor } from '../../lib/docking-store.js';
import { generateMarineVersion, mergeGenerated } from '../../lib/docking-generation.js';
const args=process.argv.slice(2);
if(!args.includes('--allow-paid'))throw new Error('Review costs and explicitly pass --allow-paid to process bounded AI generation jobs.');
const maxIndex=args.indexOf('--max-jobs');const maxJobs=maxIndex<0?1:Number(args[maxIndex+1]);
if(!Number.isInteger(maxJobs)||maxJobs<1||maxJobs>10)throw new Error('max-jobs must be between 1 and 10.');
if(!process.env.OPENAI_API_KEY)throw new Error('Configure OPENAI_API_KEY before claiming a generation job.');
const isLocal=localEnabled();
const claim=()=>isLocal?claimLocalJob():db('rpc/docking_worker_claim',{method:'POST',body:{}});
async function finish(job,status,result,error=null){
 if(isLocal)return finishLocalJob(job,status,result,error);
 return db('rpc/docking_worker_finish',{method:'POST',body:{job_id:job.id,worker_lease:job.lease_id,new_status:status,job_result:result,error_message:error}});
}
for(let index=0;index<maxJobs;index++){
 const job=await claim();if(!job){console.log('No eligible job is available; no AI request made.');break;}
 try{
  if(job.kind==='ingest'){
   // Keep uploaded archives private. Validation/extraction is delegated to the local bounded processor.
   const directory=process.env.DOCKING_WORKER_DIRECTORY;
   if(!directory||!process.env.DOCKING_PYTHON)throw new Error('Configure a private worker directory and Python image/PDF processing runtime.');
   const root=resolve(directory,job.id);await mkdir(root,{recursive:true});
   const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
   const url=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
   const objectKey=job.payload.object_key;if(typeof objectKey!=='string'||!/^uploads\/[a-f0-9-]+\.(jpg|jpeg|png|webp|pdf|zip)$/.test(objectKey))throw new Error('Invalid upload object key.');
   const response=await fetch(`${url}/storage/v1/object/docking-private/${objectKey}`,{headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`})},signal:AbortSignal.timeout(60000)});
   if(!response.ok)throw new Error('Uploaded private object unavailable.');
   const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length!==job.payload.size||bytes.length>200*1024*1024)throw new Error('Upload size mismatch.');
   const file=join(root,'upload'+objectKey.slice(objectKey.lastIndexOf('.')));await writeFile(file,bytes);
   await promisify(execFile)(process.env.DOCKING_PYTHON,[fileURLToPath(new URL('./process-upload.py',import.meta.url)),'--file',file,'--output',join(root,'processed')],{timeout:300000,maxBuffer:1000000});
   await finish(job,'needs_review',{summary:'Upload signatures and archive paths validated. Private extraction output is ready for OCR and source review before explicit import.'});
  }else{
   const localStore=isLocal?storeFor({id:job.user_id},'',{role:'editor'}):null;
   const allContent=isLocal?await localStore.content():await db('docking_content?select=*&limit=1000');
   const assets=isLocal?await localStore.assets():await db('docking_assets?select=*&limit=1000');
   const versions=isLocal?await localStore.versions(job.payload.article_id):await db(`docking_versions?article_id=eq.${job.payload.article_id}&order=created_at.asc&select=*&limit=100`);
   const outline=allContent.find(item=>item.id===job.payload.article_id&&item.kind==='article');
   const current=versions.at(-1)|| (outline?.data.source_ids?.length?{id:null,article_id:outline.id,data:{title:outline.title,objective:outline.data.objective,source_ids:outline.data.source_ids,variants:{},term_ids:[],related_ids:[]}}:null);
   if(!current)throw new Error('No source-supported learning objective exists for this job.');
   if(!current.id&&job.payload.scope!=='article')throw new Error('Generate the initial article before regenerating a selected section.');
   const generated=await generateMarineVersion(current,allContent.filter(item=>item.kind==='source'),assets,job.payload);
   const data=mergeGenerated(current,generated,job.payload);
   if(['article','vocabulary'].includes(job.payload.scope)){
    const termIds=[];
    for(const word of generated.vocabulary){
     const id='term-'+word.word.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,85);termIds.push(id);
     // Never overwrite an already reviewed dictionary definition as a side effect of generation.
     if(allContent.some(item=>item.id===id))continue;
     const item={id,kind:'term',module_id:allContent.find(item=>item.id===current.article_id)?.module_id||null,title:word.word,position:allContent.length+termIds.length,data:{...word,verification:'AI draft; requires review',article_ids:[current.article_id],related_ids:[]}};
     if(isLocal)await localStore.saveContent(item);else await db('docking_content?on_conflict=id',{method:'POST',body:item,prefer:'resolution=ignore-duplicates,return=minimal'});
    }
    data.term_ids=termIds;delete data.vocabulary;
   }
   const next={id:'version-'+randomUUID(),article_id:current.article_id,parent_id:current.id,status:'needs_verification',created_at:new Date().toISOString(),data};
   if(isLocal)await localStore.saveVersion(next);else await db('docking_versions',{method:'POST',body:next});
   await finish(job,'needs_review',{version_id:next.id,summary:'A new source-linked draft was saved. Previous versions and publication state are unchanged.'});
  }
 }catch(error){await finish(job,'failed',null,error.status?'Generation or service validation failed; inspect configuration and authorised source evidence.':'Processing failed. Check worker runtime, upload integrity and source configuration.');console.log(`Job ${job.id} failed; no article was published.`);}
}
