import { randomUUID } from 'node:crypto';
import { isSameOrigin, json } from '../lib/auth.js';
import { requireJournalUser, authEnvironment, JournalError } from '../lib/journal-auth.js';
import { membership, storeFor, localEnabled } from '../lib/docking-store.js';
import { DockingError, LEVELS, RECORD_KINDS, CONTENT_STATES, requireId, boundedText, publicArticle, gradeQuiz, scheduleVocabulary, assertSafeUpload } from '../lib/docking-model.js';
import { retrieveEvidence, answerTutor } from '../lib/docking-ai.js';

export default async function handler(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET','POST'].includes(req.method)) return json(res, 405, { error: 'Method not allowed' });
  if (req.method === 'POST' && !isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });
  try {
    const { user, token } = await requireJournalUser(req);
    const member = await membership(user, token);
    if (!member) throw new DockingError(403, 'This account has not been granted access to the private Docking centre.');
    const store = storeFor(user, token, member);
    const query = new URL(req.url, 'http://localhost').searchParams;
    const action = req.method === 'GET' ? query.get('action') || 'bootstrap' : req.body?.action;
    const body = req.body || {};
    const editor = () => { if (member.role !== 'editor') throw new DockingError(403, 'Editor access required.'); };
    const articleVersion = async (articleId, versionId) => {
      const versions = await store.versions(requireId(articleId));
      const version = versionId ? versions.find(version => version.id === versionId) : versions.filter(version => version.status === 'published').sort((a,b) => b.created_at.localeCompare(a.created_at))[0] || (member.role === 'editor' ? versions.at(-1) : null);
      if (!version) throw new DockingError(404, 'No accessible article version was found.');
      return version;
    };
    if (req.method === 'GET') {
      if (action === 'bootstrap') {
        const [content, assets, records, attempts, versionIndex] = await Promise.all([store.content(),store.assets(),store.records(),store.attempts(),store.versionIndex()]);
        return json(res, 200, { user: { id: user.id, email: user.email, role: member.role },
          content: content.map(item => {
            if (item.kind === 'source') return { ...item, data: { ...item.data, text: undefined } };
            if (item.kind === 'article') {
              const versions=versionIndex.filter(version=>version.article_id===item.id).sort((a,b)=>b.created_at.localeCompare(a.created_at));
              const visible=versions.find(version=>version.status==='published') || versions[0];
              return {...item,data:{...item.data,has_version:!!visible,status:visible?.status||'planned'}};
            }
            return item;
          }),
          assets: assets.map(({ object_key, ...asset }) => asset), records, attempts });
      }
      if (action === 'article') return json(res, 200, { version: publicArticle(await articleVersion(query.get('id'), query.get('version'))) });
      if (action === 'asset') {
        const id = requireId(query.get('id')); const asset = (await store.assets()).find(item => item.id === id);
        if (!asset) throw new DockingError(404, 'Image not found.');
        const bytes = await store.assetBytes(asset);
        res.status(200); res.setHeader('Content-Type', asset.mime || 'application/octet-stream');
        res.setHeader('Content-Disposition', `${query.get('download') === '1' ? 'attachment' : 'inline'}; filename="${id}.${asset.mime === 'image/webp' ? 'webp' : asset.mime === 'application/pdf' ? 'pdf' : 'jpg'}"`);
        return res.send(bytes);
      }
      if (action === 'source') {
        const source = (await store.content()).find(item => item.id === requireId(query.get('id')) && item.kind === 'source');
        if (!source) throw new DockingError(404, 'Source not found.');
        return json(res, 200, { source });
      }
      if (action === 'admin') { editor(); return json(res, 200, { jobs: await store.jobs(), local: localEnabled() }); }
      if (action === 'versions') { editor(); return json(res, 200, { versions: (await store.versions(requireId(query.get('id')))).map(publicArticle) }); }
      if (action === 'editor-version') { editor(); return json(res, 200, { version: await articleVersion(query.get('id'),query.get('version')) }); }
      if (action === 'tutor-history') return json(res, 200, { messages: await store.tutorHistory() });
      if (action === 'export') { editor(); return json(res, 200, { content: await store.content(), assets: (await store.assets()).map(({ object_key, ...asset }) => asset), jobs: await store.jobs() }); }
      throw new DockingError(400, 'Unknown Docking request.');
    }
    if (action === 'record') {
      if (!RECORD_KINDS.includes(body.kind)) throw new DockingError(400, 'Invalid learning record.');
      const key = requireId(body.key); const data = body.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new DockingError(400, 'Invalid record data.');
      let checked;
      if (body.kind === 'progress') {
        if (!Number.isFinite(data.position) || data.position < 0 || data.position > 1 || !Number.isInteger(data.seconds_delta || 0) || (data.seconds_delta || 0) < 0 || (data.seconds_delta || 0) > 120 || !LEVELS.includes(data.level)) throw new DockingError(400, 'Invalid reading progress.');
        checked = { position: data.position, seconds_delta: data.seconds_delta || 0, level: data.level, completed: data.completed === true };
      } else if (body.kind === 'preferences') {
        if (!LEVELS.includes(data.level) || !['english','paragraph','bilingual','chinese'].includes(data.mode) || ![15,30,60].includes(data.session_minutes) || !Number.isFinite(data.wpm) || data.wpm < 60 || data.wpm > 300 || !Number.isFinite(data.font_size) || data.font_size < 16 || data.font_size > 30 || !Number.isFinite(data.line_height) || data.line_height < 1.4 || data.line_height > 2.4) throw new DockingError(400, 'Invalid reading preferences.');
        checked = { level: data.level, mode: data.mode, session_minutes: data.session_minutes, wpm: data.wpm, font_size: data.font_size, line_height: data.line_height, theme: data.theme === 'dark' ? 'dark' : 'light' };
      } else if (body.kind === 'vocabulary') {
        const content = await store.content(); if (!content.some(item => item.kind === 'term' && item.id === key)) throw new DockingError(404, 'Dictionary term not found.');
        const old = (await store.records()).find(record => record.kind === 'vocabulary' && record.key === key)?.data;
        checked = body.rating ? scheduleVocabulary(old, body.rating) : old || { status: 'learning', repetitions: 0, due_at: new Date().toISOString() };
      } else checked = { saved_at: new Date().toISOString() };
      return json(res, 200, { record: await store.saveRecord(body.kind, key, checked, body.remove === true) });
    }
    if (action === 'quiz') {
      const visible = await articleVersion(body.article_id, body.version_id);
      const version = await store.gradingVersion(visible); const result = gradeQuiz(version.data, body.answers);
      return json(res, 200, { attempt: await store.addAttempt({ article_id: version.article_id, version_id: version.id, ...result }) });
    }
    if (action === 'tutor') {
      const question = boundedText(body.question, 2000, 'question');
      const context = { level: LEVELS.includes(body.level) ? body.level : 'B2', term: typeof body.term === 'string' ? body.term.slice(0,100) : '' };
      if (body.term_id) {
        const term = (await store.content()).find(row => row.kind === 'term' && row.id === requireId(body.term_id));
        if (!term) throw new DockingError(404, 'Term not found.');
        context.term = term.title; context.source_ids = term.data.source_ids || [];
      }
      if (body.article_id) {
        const version = await articleVersion(body.article_id);
        context.article_title = version.data.title; context.source_ids = [...(context.source_ids || []), ...version.data.source_ids];
        if (body.paragraph_id) context.paragraph = version.data.variants[context.level].find(paragraph => paragraph.id === body.paragraph_id)?.en;
      }
      let selectedImage = null;
      if (body.asset_id) {
        const asset = (await store.assets()).find(asset => asset.id === requireId(body.asset_id));
        if (!asset) throw new DockingError(404, 'Image not found.');
        context.image = { title: asset.title, description: asset.description_en, verification: asset.verification, source_id: asset.source_id };
        context.source_ids = [...(context.source_ids || []), asset.source_id];
        if (['image/jpeg','image/png','image/webp'].includes(asset.mime)) {
          const bytes = await store.assetBytes(asset);
          if (bytes.length > 6000000) throw new DockingError(400,'Choose an optimised image rather than the full-resolution original for the tutor.');
          selectedImage = {mime:asset.mime,bytes};
        }
      }
      const evidence = retrieveEvidence(question, await store.content(), context);
      if (evidence.length) {
        if (!process.env.OPENAI_API_KEY) throw new DockingError(503, 'Configure the server OpenAI key to use the tutor. No AI request was made.');
        if (!await store.claimAI('tutor', 10)) throw new DockingError(429, 'Daily tutor allowance reached. Your saved learning remains available.');
      }
      const answer = await answerTutor(question, evidence, context, selectedImage);
      return json(res, 200, { message: await store.addTutor({ question, context, answer }) });
    }
    if (action === 'queue-generation') {
      editor(); const articleId = requireId(body.article_id);
      if (!['article','paragraph','level','vocabulary','quiz','translation','case'].includes(body.scope) || !LEVELS.includes(body.level || 'B2')) throw new DockingError(400, 'Invalid generation scope.');
      const content = await store.content(); const article = content.find(item => item.id === articleId && item.kind === 'article');
      if (!article?.data.source_ids?.length) throw new DockingError(400, 'Choose an article with source evidence before queuing generation.');
      const jobs = await store.jobs();
      if (jobs.some(job => ['queued','running'].includes(job.status) && job.payload?.article_id === articleId && job.payload?.scope === body.scope && job.payload?.level === (body.level || 'B2'))) throw new DockingError(409, 'An equivalent job is already queued or running.');
      return json(res, 202, { job: await store.addJob({ kind: 'generate', status: 'queued', payload: { article_id: articleId, scope: body.scope, level: body.level || 'B2', paragraph_id: body.paragraph_id ? requireId(body.paragraph_id) : null, source_ids: article.data.source_ids } }) });
    }
    if (action === 'save-version') {
      editor(); const current = await articleVersion(body.article_id, body.version_id);
      const title = boundedText(body.title, 120, 'title'); const level = body.level;
      if (!LEVELS.includes(level) || !Array.isArray(body.paragraphs) || body.paragraphs.length < 1 || body.paragraphs.length > 30) throw new DockingError(400, 'Invalid article paragraphs.');
      const paragraphs = body.paragraphs.map((paragraph, index) => ({ source_ids: current.data.source_ids, image_ids: [], ...current.data.variants[level]?.[index], id: `p${index+1}`, en: boundedText(paragraph.en, 8000, 'English paragraph'), cn: boundedText(paragraph.cn, 8000, 'Chinese paragraph') }));
      const next = { id: `version-${randomUUID()}`, article_id: current.article_id, status: 'needs_verification', parent_id: current.id, created_at: new Date().toISOString(),
        data: { ...current.data, title, variants: { ...current.data.variants, [level]: paragraphs }, verification: 'Editorial changes require source and translation review.' } };
      return json(res, 201, { version: publicArticle(await store.saveVersion(next)) });
    }
    if (action === 'status') {
      editor(); if (!CONTENT_STATES.includes(body.status)) throw new DockingError(400, 'Invalid content status.');
      const current = await articleVersion(body.article_id, body.version_id);
      const allowed = { draft: ['needs_verification','archived'], needs_verification: ['reviewed','archived'], reviewed: ['published','needs_verification','archived'], published: ['archived'], archived: ['needs_verification'] };
      if (!allowed[current.status]?.includes(body.status)) throw new DockingError(409, 'Review content before publishing. Published versions must be replaced through a new draft.');
      return json(res, 200, { version: publicArticle(await store.setVersionStatus(current.id, body.status)) });
    }
    if (action === 'save-module') {
      editor(); const id = requireId(body.id);
      return json(res, 200, { module: await store.saveContent({ id, kind: 'module', module_id: id, title: boundedText(body.title, 120, 'module title'), position: Math.max(0, Math.min(999, Number(body.position) || 0)), data: { description: boundedText(body.description, 2000, 'description'), icon: 'compass' } }) });
    }
    if (action === 'save-topic') {
      editor(); const content=await store.content(); const moduleId=requireId(body.module_id);
      if (!content.some(item=>item.id===moduleId&&item.kind==='module') || !Array.isArray(body.source_ids) || !body.source_ids.length || body.source_ids.length>20 || !body.source_ids.every(id=>content.some(item=>item.id===id&&item.kind==='source'))) throw new DockingError(400,'Select an existing module and actual source evidence.');
      const item={id:'article-'+randomUUID(),kind:'article',module_id:moduleId,title:boundedText(body.title,120,'learning topic'),position:content.filter(item=>item.kind==='article').length+1,
        data:{objective:boundedText(body.objective,2000,'learning objective'),source_ids:[...new Set(body.source_ids)],status:'planned',has_version:false,term_ids:[]}};
      return json(res,201,{topic:await store.saveContent(item)});
    }
    if (action === 'save-term') {
      editor(); const title=boundedText(body.title,100,'term');const content=await store.content();
      if (!['marine','general','expression'].includes(body.category)||!Array.isArray(body.source_ids)||!body.source_ids.length||!body.source_ids.every(id=>content.some(item=>item.id===id&&item.kind==='source')))throw new DockingError(400,'Choose a vocabulary category and source evidence.');
      const id=body.id?requireId(body.id):'term-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,85);
      if(id==='term-')throw new DockingError(400,'Use an English term.');
      const previous=content.find(item=>item.id===id);if(previous&&previous.kind!=='term')throw new DockingError(400,'Record identifier is not a dictionary term.');
      const data={...previous?.data,category:body.category,source_ids:body.source_ids,verification:'Editor-maintained definition; verify against the identified source.',related_ids:previous?.data.related_ids||[],article_ids:previous?.data.article_ids||[]};
      for(const field of ['cn','definition_en','marine_definition','example_en','example_cn','location'])data[field]=boundedText(body[field],4000,field);
      data.word_class=boundedText(body.word_class||'technical term',100,'word class');data.ipa=boundedText(body.ipa||'',150,'pronunciation',true);data.collocations=boundedText(body.collocations||'',1000,'collocations',true).split(';').map(item=>item.trim()).filter(Boolean);
      return json(res,200,{term:await store.saveContent({id,kind:'term',module_id:body.module_id?requireId(body.module_id):previous?.module_id||null,title,position:previous?.position||content.length+1,data})});
    }
    if (action === 'save-quiz') {
      editor(); const current=await articleVersion(body.article_id,body.version_id);const index=Number(body.question_index);const existing=current.data.quizzes[index];
      if(!existing)throw new DockingError(400,'Choose an existing quiz question.');
      const next=structuredClone(current);next.id='version-'+randomUUID();next.parent_id=current.id;next.status='needs_verification';next.created_at=new Date().toISOString();
      const question={...existing,question:boundedText(body.question,2000,'question'),explanation_en:boundedText(body.explanation_en,4000,'English explanation'),explanation_cn:boundedText(body.explanation_cn,4000,'Chinese explanation')};
      if(existing.type==='blank'){question.answer=boundedText(body.answer,200,'written answer');question.accepted_answers=[question.answer];}
      else{
        if(!Array.isArray(body.options)||body.options.length<2||body.options.length>6||!Number.isInteger(body.answer)||body.answer<0||body.answer>=body.options.length)throw new DockingError(400,'Provide the options and a valid correct-answer index.');
        question.options=body.options.map(option=>boundedText(option,1000,'answer option'));question.answer=body.answer;
        if(!Array.isArray(body.incorrect_explanations)||body.incorrect_explanations.length!==body.options.length)throw new DockingError(400,'Explain why each incorrect option is wrong.');
        question.incorrect_explanations=body.incorrect_explanations.map((reason,i)=>i===body.answer?'':boundedText(reason,2000,'incorrect-answer explanation'));
      }
      next.data.quizzes[index]=question;next.data.verification='Quiz edited; verify questions and all answer explanations before publication.';
      return json(res,201,{version:publicArticle(await store.saveVersion(next))});
    }
    if (action === 'save-reference') {
      editor(); const url=boundedText(body.url,2000,'reference URL');
      try{if(new URL(url).protocol!=='https:')throw new Error();}catch{throw new DockingError(400,'Use an HTTPS reference URL.');}
      if(body.reviewed!==true||!/^\d{4}-\d{2}-\d{2}$/.test(body.verified_on||''))throw new DockingError(400,'Record the date on which you checked the reference.');
      return json(res,201,{reference:await store.saveContent({id:'reference-'+randomUUID(),kind:'reference',module_id:null,title:boundedText(body.title,120,'reference title'),position:0,data:{url,organisation:boundedText(body.organisation,200,'organisation'),edition:boundedText(body.edition,200,'edition/date'),scope:boundedText(body.scope,3000,'applicability note'),verified_on:body.verified_on}})});
    }
    if (action === 'upload-ticket') {
      editor(); const extension = assertSafeUpload(body.filename, body.mime, body.size);
      if (localEnabled()) throw new DockingError(409, 'For local ingestion use the documented source processor. Signed uploads require configured private Supabase Storage.');
      const objectKey = `uploads/${randomUUID()}${extension}`; const { url, key } = authEnvironment();
      const response = await fetch(`${url}/storage/v1/object/upload/sign/docking-private/${objectKey}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) });
      const signed = await response.json().catch(() => ({}));
      if (!response.ok || typeof signed.url !== 'string' || !signed.url.startsWith('/object/upload/sign/')) throw new DockingError(503, 'Private upload configuration is unavailable.');
      const job = await store.addJob({ kind: 'ingest', status: 'awaiting_upload', payload: { filename: body.filename, mime: body.mime, size: body.size, object_key: objectKey } });
      return json(res, 201, { job, upload_url: `${url}/storage/v1${signed.url}` });
    }
    if (action === 'confirm-upload') {
      editor(); const jobId = boundedText(body.job_id, 36, 'upload job');
      if (!/^[a-f0-9-]{36}$/.test(jobId)) throw new DockingError(400, 'Invalid upload job.');
      const jobs = await store.jobs(); const job = jobs.find(item => item.id === jobId && item.kind === 'ingest' && item.status === 'awaiting_upload');
      if (!job) throw new DockingError(404, 'Upload job not found.');
      // Validation and extraction happen in the bounded worker, not in the browser request.
      if (localEnabled()) throw new DockingError(409, 'Use the local ingestion tool.');
      const { marineDb } = await import('../lib/docking-store.js');
      await marineDb(token, `docking_jobs?id=eq.${jobId}`, { method: 'PATCH', body: { status: 'queued' } });
      return json(res, 202, { status: 'queued' });
    }
    throw new DockingError(400, 'Unknown Docking action.');
  } catch (error) {
    const safe = error instanceof DockingError || error instanceof JournalError;
    return json(res, error.status || 503, { error: safe ? error.message : 'The private Marine service is unavailable. Your existing reading and journal are unchanged.' });
  }
}
