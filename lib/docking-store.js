import { readFile, writeFile, rename, mkdir, rmdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { authEnvironment } from './journal-auth.js';
import { DockingError } from './docking-model.js';
import { db } from './storage.js';

let queue = Promise.resolve();
const localRoot = () => !process.env.VERCEL && process.env.DOCKING_LOCAL_DATA_DIR ? resolve(process.env.DOCKING_LOCAL_DATA_DIR) : null;
export const localEnabled = () => !!localRoot();
export async function marineDb(token, endpoint, { method = 'GET', body } = {}) {
  const { url, key } = authEnvironment();
  const response = await fetch(`${url}/rest/v1/${endpoint}`, { method,
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation,resolution=merge-duplicates' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new DockingError(503, 'Marine database is unavailable. Check the Docking migration and membership configuration.');
  return data;
}
async function localLibrary() {
  try { return JSON.parse(await readFile(resolve(localRoot(), 'library.json'), 'utf8')); }
  catch { throw new DockingError(503, 'Private source library has not been prepared. Run the local ingestion and curriculum tools.'); }
}
async function localState() {
  try { return JSON.parse(await readFile(resolve(localRoot(), 'learning-state.json'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return { records: [], attempts: [], jobs: [], tutor: [], usage: [] }; throw error; }
}
async function mutateLocal(callback) {
  const task = queue.then(async () => {
    const unlock = await localLock('learning-state');
    try {
    const state = await localState(); const result = await callback(state);
    const target = resolve(localRoot(), 'learning-state.json'); const temporary = `${target}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(state, null, 2)); await rename(temporary, target); return result;
    } finally { await unlock(); }
  });
  queue = task.catch(() => {}); return task;
}
async function localLock(name) {
  const lock = resolve(localRoot(), `.${name}.lock`);
  for (let count=0;count<100;count++) {
    try { await mkdir(lock); return () => rmdir(lock); }
    catch (error) { if (error.code !== 'EEXIST') throw error; await new Promise(resolve => setTimeout(resolve,25)); }
  }
  throw new DockingError(409,'Private local library is busy. Retry shortly.');
}
export async function claimLocalJob() {
  if (!localEnabled()) throw new Error('Local worker requires explicit local configuration.');
  return mutateLocal(state => {
    const job = state.jobs.find(job => job.user_id === process.env.DOCKING_LOCAL_OWNER_ID && (job.status==='queued'||job.status==='running'&&Date.parse(job.lease_until)<Date.now()) && (job.attempts||0)<3);
    if (!job) return null;
    if (job.kind==='generate') {
      const count=state.usage.filter(item=>item.user_id===job.user_id&&item.kind==='generation'&&Date.parse(item.created_at)>Date.now()-86400000).length;
      if(count>=3)return null;
      state.usage.push({user_id:job.user_id,kind:'generation',created_at:new Date().toISOString()});
    }
    Object.assign(job,{status:'running',attempts:(job.attempts||0)+1,lease_id:randomUUID(),lease_until:new Date(Date.now()+600000).toISOString()});return structuredClone(job);
  });
}
export async function finishLocalJob(job,status,result,error=null) {
  return mutateLocal(state=>{const current=state.jobs.find(row=>row.id===job.id&&row.lease_id===job.lease_id&&row.status==='running');if(!current)return false;Object.assign(current,{status,result,error,lease_until:null});return true;});
}
export async function membership(user, token) {
  if (localEnabled()) return user.id === process.env.DOCKING_LOCAL_OWNER_ID ? { role: 'editor' } : null;
  return (await marineDb(token, `docking_members?user_id=eq.${user.id}&select=role`))?.[0] || null;
}
export function storeFor(user, token, member) {
  return {
    async content() {
      if (localEnabled()) return (await localLibrary()).content;
      return await marineDb(token, `docking_content?select=*&order=position.asc&limit=1000`);
    },
    async assets() {
      if (localEnabled()) return (await localLibrary()).assets;
      return await marineDb(token, 'docking_assets?select=*&order=id.asc&limit=1000');
    },
    async versions(articleId) {
      if (localEnabled()) return (await localLibrary()).versions.filter(version => version.article_id === articleId && (member.role === 'editor' || version.status === 'published'));
      return (await marineDb(token, `${member.role === 'editor' ? 'docking_versions' : 'docking_readings'}?article_id=eq.${articleId}&select=*&order=created_at.desc&limit=100`)).reverse();
    },
    async versionIndex() {
      if (localEnabled()) return (await localLibrary()).versions.filter(version => member.role === 'editor' || version.status === 'published').map(({id,article_id,status,created_at})=>({id,article_id,status,created_at}));
      return await marineDb(token,`${member.role === 'editor' ? 'docking_versions' : 'docking_readings'}?select=id,article_id,status,created_at&limit=5000`);
    },
    async gradingVersion(visibleVersion) {
      if (localEnabled()) return visibleVersion;
      // Called only after membership and version visibility have been checked with the user JWT.
      const rows=await db(`docking_versions?id=eq.${visibleVersion.id}&article_id=eq.${visibleVersion.article_id}&select=*&limit=1`);
      const version=rows[0];
      if (!version || (member.role !== 'editor' && version.status !== 'published')) throw new DockingError(404,'No accessible quiz version was found.');
      return version;
    },
    async saveVersion(version) {
      if (localEnabled()) {
        const task = queue.then(async () => {
          const unlock=await localLock('library');try {
          const library = await localLibrary();
          if (library.versions.some(existing => existing.id === version.id)) throw new DockingError(409, 'A content version is immutable. Create a new version instead.');
          library.versions.push(version);
          const path = resolve(localRoot(), 'library.json'); const temporary = `${path}.${randomUUID()}.tmp`;
          await writeFile(temporary, JSON.stringify(library)); await rename(temporary, path); return version;
          } finally {await unlock();}
        }); queue = task.catch(() => {}); return task;
      }
      return (await marineDb(token, 'docking_versions', { method: 'POST', body: version }))[0];
    },
    async setVersionStatus(id, status) {
      if (localEnabled()) {
        const task = queue.then(async () => {
          const unlock=await localLock('library');try {
          const library = await localLibrary(); const version = library.versions.find(item => item.id === id);
          if (!version) throw new DockingError(404, 'Version not found.');
          version.status = status;
          const path = resolve(localRoot(), 'library.json'); const temporary = `${path}.${randomUUID()}.tmp`;
          await writeFile(temporary, JSON.stringify(library)); await rename(temporary, path); return version;
          } finally {await unlock();}
        }); queue = task.catch(() => {}); return task;
      }
      return (await marineDb(token, `docking_versions?id=eq.${id}`, { method: 'PATCH', body: { status } }))[0];
    },
    async saveContent(item) {
      if (localEnabled()) {
        const task = queue.then(async () => {
          const unlock=await localLock('library');try {
          const library = await localLibrary(); const index = library.content.findIndex(row => row.id === item.id);
          if (index < 0) library.content.push(item); else library.content[index] = item;
          const path = resolve(localRoot(), 'library.json'); const temporary = `${path}.${randomUUID()}.tmp`;
          await writeFile(temporary, JSON.stringify(library)); await rename(temporary, path); return item;
          } finally {await unlock();}
        }); queue = task.catch(() => {}); return task;
      }
      return (await marineDb(token, 'docking_content?on_conflict=id', { method: 'POST', body: item }))[0];
    },
    async records() {
      if (localEnabled()) return (await localState()).records.filter(record => record.user_id === user.id);
      return await marineDb(token, `docking_records?user_id=eq.${user.id}&select=*&limit=5000`);
    },
    async saveRecord(kind, key, data, remove = false) {
      if (localEnabled()) return mutateLocal(state => {
        const index = state.records.findIndex(record => record.user_id === user.id && record.kind === kind && record.key === key);
        if (remove) { if (index >= 0) state.records.splice(index, 1); return null; }
        const old = index < 0 ? {} : state.records[index].data;
        const value = { ...old, ...data };
        if (kind === 'progress') {
          value.seconds = (old.seconds || 0) + (data.seconds_delta || 0); delete value.seconds_delta;
          value.completed = !!old.completed || (data.completed === true && data.position >= .98);
        }
        const record = { user_id: user.id, kind, key, data: value, updated_at: new Date().toISOString() };
        if (index < 0) state.records.push(record); else state.records[index] = record; return record;
      });
      return await marineDb(token, 'rpc/docking_save_record', { method: 'POST', body: { record_kind: kind, record_key: key, record_data: data, remove_record: remove } });
    },
    async attempts() {
      if (localEnabled()) return (await localState()).attempts.filter(attempt => attempt.user_id === user.id);
      return await marineDb(token, `docking_attempts?user_id=eq.${user.id}&select=*&order=created_at.desc&limit=1000`);
    },
    async addAttempt(attempt) {
      const row = { ...attempt, id: randomUUID(), user_id: user.id, created_at: new Date().toISOString() };
      if (localEnabled()) return mutateLocal(state => { state.attempts.push(row); return row; });
      // Results are server graded. A learner cannot insert a score through PostgREST.
      return (await db('docking_attempts', { method: 'POST', body: row }))[0];
    },
    async jobs() {
      if (localEnabled()) return (await localState()).jobs.filter(job => member.role === 'editor' || job.user_id === user.id);
      return await marineDb(token, 'docking_jobs?select=*&order=created_at.desc&limit=100');
    },
    async addJob(job) {
      const row = { ...job, id: randomUUID(), user_id: user.id, created_at: new Date().toISOString() };
      if (localEnabled()) return mutateLocal(state => { state.jobs.push(row); return row; });
      return (await marineDb(token, 'docking_jobs', { method: 'POST', body: row }))[0];
    },
    async tutorHistory() {
      if (localEnabled()) return (await localState()).tutor.filter(message => message.user_id === user.id).slice(-30);
      return await marineDb(token, `docking_tutor_messages?user_id=eq.${user.id}&select=*&order=created_at.desc&limit=30`);
    },
    async addTutor(message) {
      const row = { ...message, id: randomUUID(), user_id: user.id, created_at: new Date().toISOString() };
      if (localEnabled()) return mutateLocal(state => { state.tutor.push(row); return row; });
      return (await marineDb(token, 'docking_tutor_messages', { method: 'POST', body: row }))[0];
    },
    async claimAI(kind, limit) {
      if (localEnabled()) return mutateLocal(state => {
        const cutoff = Date.now() - 86400000;
        if (state.usage.filter(item => item.user_id === user.id && item.kind === kind && Date.parse(item.created_at) > cutoff).length >= limit) return false;
        state.usage.push({ user_id: user.id, kind, created_at: new Date().toISOString() }); return true;
      });
      return await marineDb(token, 'rpc/docking_claim_ai', { method: 'POST', body: { usage_kind: kind } });
    },
    async assetBytes(asset) {
      if (localEnabled()) {
        const path = resolve(localRoot(), asset.object_key);
        if (!path.startsWith(localRoot() + sep)) throw new DockingError(400, 'Invalid asset path.');
        return await readFile(path);
      }
      const { url, key } = authEnvironment();
      const encoded = asset.object_key.split('/').map(encodeURIComponent).join('/');
      const response = await fetch(`${url}/storage/v1/object/authenticated/docking-private/${encoded}`, {
        headers: { apikey: key, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new DockingError(404, 'Private image unavailable.');
      return Buffer.from(await response.arrayBuffer());
    }
  };
}
