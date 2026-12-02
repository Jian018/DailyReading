# ScrollMind Marine architecture assessment

The existing app is buildless vanilla JavaScript. `index.html`, `app.js`, `content.js` and `style.css` implement the public reader; `journal.js` is an independent authenticated journal. Vercel maps `api/*.js` to Node serverless handlers. Supabase REST/RPC stores shared article batches, shared reading progress and private journal entries. OpenAI Responses API with strict structured outputs runs only on the server.

Reusable infrastructure: `lib/journal-auth.js` verifies Supabase access tokens and manages account identity; `api/journal-auth.js` supplies password login, refresh and logout; `lib/auth.js` supplies same-origin mutation checks and no-store JSON; the existing OpenAI request pattern supplies model/env conventions. Reader interaction patterns (speed, pause, vocabulary, quiz explanations) can be reused without changing the public DOM or local storage keys. Marine records, vocabulary and preferences must never use `scrollmind-ai-v1` or journal recovery keys.

## Route and privacy boundary

`/docking` and every nested `/docking/*` route serve a separate application shell. The public homepage and navigation are untouched. Vercel rewrites and the local dev server implement identical nested-route fallback. Shell/assets contain no source text, article bodies, images or credentials. The shell and all marine responses carry `X-Robots-Tag: noindex, nofollow, noarchive`; the shell also carries matching metadata.

`/api/docking` validates the existing Supabase session, then checks membership in `docking_members`. Authentication alone is insufficient. Private catalog, article, dictionary, inventory, learning records, quiz grading and tutor requests use this boundary. An editor role additionally gates upload, generation, review, publication and exports. Supabase RLS repeats membership and per-user ownership checks. Storage bucket objects are private and fetched through an authenticated proxy, never public URLs.

Original photographs, OCR output and generated teaching material are prepared in a local private data directory outside the repository. They must not be pushed to the public GitHub repository. A separate explicit import step writes them to the configured private database/storage after approval. Local development can use a file-backed adapter only when a specific local owner is configured; it is disabled on Vercel.

## Content and evidence

Inventory every original with a SHA-256 identity, orientation, dimensions, OCR text, page/caption evidence, duplicate/quality flags and processing state. Preserve original bytes. Optimised page and figure crops are derivatives with separate IDs and crop boxes; OCR remains unverified transcription until visually checked. Do not guess measurements or publication metadata.

Store modules, sources, assets, dictionary terms and versioned articles separately. Each article version retains its status and previous reviewed versions. Paragraphs carry source IDs, image associations and translations. All four reading levels share a fact/evidence map. Quiz questions and answers stay on the server until the learner submits an attempt. Published content is stable across page visits; generation creates a draft and never silently publishes it.

## Learning and AI

Per-user progress, bookmarks, vocabulary schedules, quiz attempts, preferences and tutor histories are separate records. Reading completion and demonstrated quiz performance remain distinct. Recommendations advance through the curriculum and review weak topics. AI tutoring retrieves authorised source excerpts and the current article context before using OpenAI; references are validated against retrieved IDs and inadequate evidence is reported explicitly. Generation and tutoring use atomic daily quotas and persistent job records; no AI call occurs on a normal page render.

## Database answer boundary

Learners use the sanitised `docking_readings` view. Raw version access is editor-only, including direct PostgREST reads. Grading verifies accessible version membership first, then uses the server credential for the exact raw answer lookup and attempt insert. This is the limited privileged exception to normal user-JWT data access. See SECURITY.md.
