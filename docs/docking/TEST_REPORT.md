# Verification report — 2026-12-02

## Automated application and database checks

Executed `node --test tests/*.test.js` with `PGLITE_MODULE_PATH` pointing to a local PGlite runtime: **46 tests passed, zero failed, zero skipped**. This includes existing public/API/English Journal tests and the new Marine tests. The PostgreSQL migrations were executed against isolated PGlite databases, including applying the Marine migration twice.

Marine checks cover anonymous/non-member denials; private source/image access; metadata sanitisation; quiz answer stripping; server scoring and persistence; reading versus mastery; authenticated record ownership; vocabulary scheduling; same-origin writes; immutable versions and publication transitions; source-supported new topics; bounded/deduplicated jobs and leases; Vercel local-adapter exclusion; lexical retrieval including Chinese dictionary mapping; unsupported citations; selected image input; and unchanged public homepage/noindex/refresh configuration.

Actual PostgreSQL checks cover member/editor/learner/outsider policies, private Storage policy behavior, other-user history isolation, raw answer-bearing versions hidden from learners, the sanitised published-reading view, denial of forged direct score inserts, daily AI quotas, restricted quota RPCs and lease-guarded worker completion. PGlite exercises PostgreSQL SQL/RLS behavior; it is not a test of hosted Supabase Auth/Storage/HTTP integration.

## Upload and archive checks

Executed `python tests/docking-ingest.test.py` with Pillow: **3 tests passed** (including subcases for traversal, absolute/drive paths, backslashes, unsupported active extensions, symlinks, compression bombs, safe nested extraction and overwrite prevention). PDF rendering was not tested because PyMuPDF is not installed in this worker runtime. The actual supplied collection is JPG-only.

## Private source audit

Executed `node scripts/docking/verify-library.mjs PRIVATE_DIRECTORY`: 41 original SHA-256 hashes matched; all 382 files existed inside the private root; source/original/paragraph/image/term/question links resolved; 10 versions, 260 bilingual paragraphs, 80 terms and 30 questions were inspected structurally. All ten actual pilot statuses remain `needs_verification`.

## Browser → API → private learning state

Verified using the actual application and API handlers on localhost:4183, with a disposable private-library copy and local file persistence. External Auth/AI were deliberately stubbed with an isolated fake account and clearly labelled AI test reply. No real provider request or production data mutation occurred.

Observed sign-out/login and password-field clearing; private home; B1/B2/C1/Professional readings; English/paragraph/bilingual/Chinese bodies and Chinese case/takeaway text; paragraph translation; bookmarks; vocabulary details/save/Good review; Chinese dictionary search; authenticated inline image display, zoom and image→tutor context; source-cited test tutor history; honest provider error message; quiz submission yielding 100% with source-linked explanations; separate read/quiz statistics after reload; nested route refresh and position persistence; editor version/answer review; durable queue after reload and immediate queued-row display.

Desktop layout checked at 1440×1000; mobile at 390×844, with no page-width overflow (document width approximately 375px). Browser console error/warning inspection was empty at the observed checkpoint. TTS/fullscreen availability depends on device/browser and was not certified across devices.

A low-speed auto-scroll defect was found during browser QA: repeated fractional scroll assignments could round away. The reader now accumulates fractional displacement. Rechecked real browser movement from 4px to approximately 117px while playing, then paused and saved. Manual reading time was observed in persistent state and dashboard statistics.

## Static compatibility and build limits

`node --check` passed for Marine frontend/API/libraries/import/worker/audit and local server. `git diff --check` passed, with only Git's informational LF/CRLF warning. Git diff of the existing public reader, public content, Journal UI/API/auth and prior migration against baseline `fb92b80` was empty. Existing application behavior is covered by its executed regression tests; the live production website and live existing AI provider were not exercised.

The repository has no lint, TypeScript or frontend production-build script. This buildless static/Node app was syntax-tested; a Vercel production build/deployment has **not** been run. Hosted Supabase migration/import, real provider generation/vision quality, custom SMTP, protected deployment access, end-to-end future PDF ingestion and production acceptance remain pending configuration and approval. Manual technical/translation/crop review is not replaced by passing tests.
