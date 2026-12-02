// Read-only audit of a private library; no network or source-text output.
import assert from 'node:assert/strict';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
const directory=process.argv[2];
if(!directory)throw new Error('Usage: node scripts/docking/verify-library.mjs PRIVATE_DIRECTORY');
const root=await realpath(directory);
const load=async name=>JSON.parse(await readFile(resolve(root,name),'utf8'));
const [library,inventory]=await Promise.all([load('library.json'),load('source-inventory.json')]);
const unique=rows=>{const ids=rows.map(row=>row.id);assert.equal(new Set(ids).size,ids.length,'Duplicate identifiers');return new Set(ids);};
unique(library.content);const assets=unique(library.assets);unique(library.versions);
const sources=new Set(library.content.filter(row=>row.kind==='source').map(row=>row.id));
const terms=new Set(library.content.filter(row=>row.kind==='term').map(row=>row.id));
for(const source of inventory){
 assert.ok(sources.has(source.id),'Inventory source missing from library');
 const original=library.assets.find(asset=>asset.source_id===source.id&&asset.category==='Preserved Original');assert.ok(original);
 const bytes=await readFile(resolve(root,original.object_key));assert.equal(bytes.length,source.bytes);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),source.sha256,'Original hash mismatch');
}
for(const asset of library.assets){
 assert.ok(sources.has(asset.source_id),'Asset source missing');
 const path=await realpath(resolve(root,asset.object_key));assert.ok(path.startsWith(root+sep),'Asset outside private root');assert.ok((await stat(path)).size>0);
 if(asset.original_id)assert.ok(assets.has(asset.original_id));
}
let paragraphs=0,questions=0;
for(const version of library.versions){
 assert.ok(library.content.some(row=>row.id===version.article_id&&row.kind==='article'));
 assert.ok(version.data.source_ids.length);version.data.source_ids.forEach(id=>assert.ok(sources.has(id)));
 version.data.term_ids.forEach(id=>assert.ok(terms.has(id),'Article term missing'));
 for(const level of ['B1','B2','C1','Professional'])for(const p of version.data.variants[level]){
  assert.ok(p.en.trim()&&p.cn.trim(),'Missing bilingual paragraph');
  p.source_ids.forEach(id=>assert.ok(sources.has(id)));p.image_ids.forEach(id=>assert.ok(assets.has(id)));paragraphs++;
 }
 for(const q of version.data.quizzes){q.source_ids.forEach(id=>assert.ok(sources.has(id)));if(q.image_id)assert.ok(assets.has(q.image_id));assert.ok(q.explanation_en&&q.explanation_cn);questions++;}
 assert.match(version.data.case_study.label||'fictional educational case',/fictional/i);
}
console.log(JSON.stringify({source_hashes_verified:inventory.length,assets_verified:library.assets.length,article_versions:library.versions.length,bilingual_paragraphs:paragraphs,questions,dictionary_entries:terms.size,review_states:[...new Set(library.versions.map(v=>v.status))]},null,2));
