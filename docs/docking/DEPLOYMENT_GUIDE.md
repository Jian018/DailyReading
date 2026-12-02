# Deployment guide — reviewed preview first

No production changes have been applied. This app is buildless: no new bundler, npm dependency, generated frontend build or production build script is introduced. Vercel serves the existing static files and Node API handlers. Keep private library data outside the deployment directory.

## 1. Prepare and inspect

Use branch `feature/marine-docking-centre`. Review the code and the private pilot library. Run Node tests and the read-only private-library audit. Keep `.env` files untracked. The existing website/Journal environment must remain configured.

## 2. Database and private storage

After authorisation, apply `supabase/migrations/20261202_marine_docking.sql` in the intended Supabase project's SQL Editor. It creates isolated `docking_*` tables, policies, RPCs, the sanitised reading view and the private storage bucket. It is additive/idempotent and does not modify existing public/Journal data. Back up the project through the normal administrative workflow before production schema changes.

Grant access to the existing Auth user UUID, not an email string:

```sql
insert into public.docking_members(user_id, role)
values ('YOUR_EXISTING_AUTH_USER_UUID'::uuid, 'editor')
on conflict (user_id) do update set role = excluded.role;
```

Use `learner` for an account that should see published lessons only. Confirm the bucket `docking-private` shows private access. Do not enable public bucket access to fix a missing image.

## 3. Server environment

Reuse `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (or legacy anon key), `SUPABASE_SECRET_KEY` (or service-role key), `OPENAI_API_KEY` and the existing authentication settings. Optional `DOCKING_OPENAI_MODEL` falls back to `OPENAI_MODEL`. Model availability must be verified with the real provider before enabling it. Never prefix server secrets for client exposure.

For local personal mode only, set `DOCKING_LOCAL_DATA_DIR` to the prepared private directory and `DOCKING_LOCAL_OWNER_ID` to the authenticated owner's UUID. **Do not set either local variable on Vercel.** For the separate upload worker use `DOCKING_WORKER_DIRECTORY` outside the public repo and `DOCKING_PYTHON` pointing to Python with Pillow (and PyMuPDF for PDFs). No automatic environment-file loading is performed by these scripts; supply variables using the shell or an approved secret manager.

## 4. Explicit private import

After approving the private destination, run from the repo with server Supabase environment configured:

```powershell
node scripts/docking/verify-library.mjs 'C:/path/to/Marine-Private-Library'
node scripts/docking/import.mjs --directory 'C:/path/to/Marine-Private-Library' --apply
```

The importer checks that the bucket is private, preserves existing version IDs and refuses to overwrite original object bytes. It imports 382 current assets, source/content records and ten draft versions. It is resumable on object duplicates but is not one cross-storage database transaction. Stop on errors, inspect the partial import and rerun after correcting the issue. Reimport updates content metadata; review before rerunning against an edited live library.

## 5. Preview and acceptance

Push a reviewed feature branch for a Vercel Preview, keeping the production branch unchanged. Verify `/`, existing reading/Journal, direct `/docking`, nested refresh, membership denials, private images, real login, record persistence, tutor citations, real provider failure handling and editor review. A real provider request incurs usage; start with one bounded approved test.

If Vercel environment variables are added/changed, deploy again so the new deployment receives them. A Supabase-only data update does not itself require redeploying unchanged app code. This feature's new code/rewrites do require a new deployment. Do not promote a preview containing unreviewed lessons to production. After review, publish chosen versions explicitly; an editor can preview drafts before publication.

## 6. Source processing and future uploads

Current original photos, OCR JSON, inventory and derivatives are already prepared locally. For new images, make EXIF-corrected OCR inputs at <=2200px and run `powershell.exe -NoProfile -File scripts/docking/ocr-windows.ps1 -InputDirectory OCR_INPUT -OutputDirectory OCR_JSON`. English Windows OCR language support is required. Then use `ingest.py --source SOURCE_DIR --ocr-dir OCR_JSON --output NEW_PRIVATE_DIR`; the page mapping/crops in this script are specific to this first photographed collection and must be adapted/reviewed for other material.

New web uploads go to private Storage, persist `awaiting_upload → queued`, and are validated/extracted by the separate worker. The current worker invocation requires configured OpenAI credentials and `--allow-paid` even when the next job is upload validation; validation itself makes no model call. Extracted output then needs OCR, classification and editorial import; end-to-end unattended cloud ingestion is not configured. Run the bounded worker from a trusted admin environment, never by exposing its service key to the browser.

## Rollback

Roll back the Vercel deployment to the earlier reviewed version; additive private tables/assets remain intact. Archive an incorrect lesson version and publish a corrected reviewed version. Do not delete originals, drop tables or clear personal history as a rollback shortcut.
