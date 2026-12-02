// Explicit private import. Never called automatically by the app or a build.
import { readFile, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { db } from '../../lib/storage.js';

const args=process.argv.slice(2);const directory=args[args.indexOf('--directory')+1];
if(!args.includes('--apply')||!args.includes('--directory'))throw new Error('Review the private library, then run with --directory PRIVATE_DIR --apply to authorise the remote import.');
const root=await realpath(resolve(directory));
const library=JSON.parse(await readFile(resolve(root,'library.json'),'utf8'));
const url=(process.env.SUPABASE_URL||'').replace(/\/$/,'');const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!key)throw new Error('Configure the server Supabase environment before private import.');
const headers={apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`})};
const bucket=await fetch(`${url}/storage/v1/bucket/docking-private`,{headers});
const config=await bucket.json();if(!bucket.ok||config.public!==false)throw new Error('A verified PRIVATE docking-private bucket is required. Import stopped.');
// Insert sources and article metadata before dependent assets and versions.
for(let i=0;i<library.content.length;i+=30)await db('docking_content?on_conflict=id',{method:'POST',body:library.content.slice(i,i+30),prefer:'resolution=merge-duplicates,return=minimal'});
for(const asset of library.assets){
 if(!/^(originals|pages|figures)\//.test(asset.object_key)||asset.object_key.split('/').some(part=>part==='..'||part===''))throw new Error('Unsafe private object key.');
 const path=await realpath(resolve(root,asset.object_key));if(!path.startsWith(root+sep))throw new Error('Asset escapes the private library.');
 const response=await fetch(`${url}/storage/v1/object/docking-private/${asset.object_key.split('/').map(encodeURIComponent).join('/')}`,{method:'POST',headers:{...headers,'Content-Type':asset.mime,'x-upsert':'false'},body:await readFile(path),signal:AbortSignal.timeout(60000)});
 if(!response.ok&&response.status!==409){const error=await response.json().catch(()=>({}));if(error.error!=='Duplicate'&&error.statusCode!=='409')throw new Error(`Private object import failed (HTTP ${response.status}). No public URL was created.`);}
}
for(let i=0;i<library.assets.length;i+=40)await db('docking_assets?on_conflict=id',{method:'POST',body:library.assets.slice(i,i+40),prefer:'resolution=ignore-duplicates,return=minimal'});
for(const version of library.versions)await db('docking_versions?on_conflict=id',{method:'POST',body:version,prefer:'resolution=ignore-duplicates,return=minimal'});
console.log(JSON.stringify({imported_content:library.content.length,private_assets:library.assets.length,article_versions:library.versions.length,publication:'Existing versions preserved; imported draft statuses unchanged.'}));
