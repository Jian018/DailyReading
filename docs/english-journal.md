# English Journal implementation

Journal is integrated into the existing ScrollMind reader. It uses vanilla JavaScript, the existing Supabase project and Vercel functions. No application dependencies were added. Article content and shared reading progress remain separate from journals.

Users sign in with an existing Supabase email/password account. The owner creates the account in the Supabase dashboard and confirms its email there; the app has no public signup or email-code endpoints. Access and refresh tokens stay in HttpOnly, SameSite=Strict cookies (Secure on deployed HTTPS). The server verifies the current user with Supabase Auth. Private reads and history requests carry that user's JWT so RLS applies. Save/delete RPCs derive the owner from `auth.uid()` and enforce optimistic concurrency; callers cannot supply an owner. Only server credentials can claim quota or publish validated AI feedback. The password field clears after each login attempt and the app never writes the password to browser storage or logs.

Today's Journal supports a saved account timezone, optional mood, three optional prompts, one-sentence entries, live English word counts, Save Draft and explicit AI review. Editing previous dates uses the same editor. AI feedback includes the untouched original, corrected and natural English, Chinese translation, up to three grammar lessons and vocabulary items, a daily learning point and encouragement. Copy and My Vocabulary use the existing application behavior.

Unfinished writing is written to browser storage on every input, scoped by account and date. It is restored after reload or failed review. Conflicting versions require an explicit comparison before saving. If browser storage is blocked, the UI warns before leaving and requires a cloud save before sign-out. AI failure never replaces the original text; the API returns the saved draft/version with review errors.

History includes a monthly calendar, a newest-first list (30 per page), title/date search, viewing, editing, deletion and totals computed from actual owner records. Empty drafts do not count as writing days or journals written. Editing text invalidates its old feedback, so correction totals describe feedback for current entry versions, rather than a lifetime count of superseded corrections.

## Setup before deployment

1. Keep the existing Supabase `schema.sql`. Apply `supabase/migrations/20261130_english_journal.sql` manually to a development/staging project first. It creates `journal_entries`, owner RLS, `journal_review_attempts`, derived-field triggers and CRUD/history/review RPCs. It does not migrate or expose shared articles. The script is safe to reapply and does not delete existing journals.
2. Keep the Supabase email authentication provider enabled. In Authentication → Users, create your personal user with an email address and a strong password, using the account-creation option rather than an email invitation. Mark the email confirmed (the dashboard may label this Auto Confirm User). This creates an account that can sign in immediately without sending a verification email. The password is for this journal account, independent of the Supabase dashboard account. For personal-only use, disable public user signups in the provider configuration after creating the account. Keep email-confirmation protection enabled for any future signup flows. No SMTP or email template change is needed for this login flow. Password recovery is handled manually through the owner's Supabase dashboard; there is no email-reset flow in the app.
3. Add the journal environment variables below to the server. Keep all existing variables. Do not paste keys into client assets. Redeploy only after separately approving production changes.
4. In staging, test password sign-in, account isolation, draft recovery, save/review/history, midnight in the configured timezone and the existing reading/admin flow. Do not use production data for QA. Switching from the earlier email-code implementation requires no additional migration; the existing journal tables and user ownership are unchanged.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_PUBLISHABLE_KEY` | Project publishable key (`sb_publishable_…`) for Auth and user-scoped database requests. Legacy `SUPABASE_ANON_KEY` is also accepted. Do not substitute the secret/service-role key. |
| `JOURNAL_DAILY_REVIEW_LIMIT` | Default `5`, bounded to 1–100. Enforced atomically per authenticated user over a rolling 24-hour window. |
| `JOURNAL_OPENAI_MODEL` | Optional model override. Falls back to existing `OPENAI_MODEL`, then the existing default `gpt-5.4-mini`. |

Existing `OPENAI_API_KEY`, `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or existing legacy service role alias) are reused. No additional secret is required. Timezone comes from the user's saved Supabase Auth metadata; missing/invalid values default to `Asia/Singapore`.

The five-review allowance uses a rolling 24-hour window, deliberately stricter than a calendar-midnight reset so changing timezones cannot reset spending limits. Attempts count after a successful database claim, even if the provider fails/refuses, because a failed request may still incur cost. Identical saved text reuses valid feedback without another AI request or quota claim. Deleting an entry does not erase its usage. An interrupted review lease recovers after two minutes.

## Changed files

| Files | Change |
| --- | --- |
| `index.html`, `journal.css`, `style.css` | Navigation, email/password sign-in form, editor, feedback, history/calendar, responsive styles and reliable hidden sections. |
| `app.js` | Pause reading while journaling; add journal vocabulary to the existing My Vocabulary collection; restore reading navigation. |
| `journal.js`, `journal-shared.js` | Journal state/UI, local recovery, conflict resolution, dates, timezone validation and English word counting. |
| `api/journal-auth.js`, `lib/journal-auth.js` | Password sign-in, verified users, refresh/logout cookies and timezone preferences. |
| `api/journal.js`, `lib/journal-storage.js`, `lib/journal.js` | Private CRUD/history, input validation, quota/lease orchestration, Responses API Structured Outputs and runtime schema validation. |
| `supabase/migrations/20261130_english_journal.sql` | Private tables, policies, derived fields and atomic database operations. |
| `tests/journal.test.js`, `tests/journal-client.test.js`, `tests/journal-database.test.js` | Server, client recovery and isolated PostgreSQL regression tests. |
| `.env.example`, `vercel.json`, `package.json`, `scripts/dev-server.js` | Configuration examples, journal function duration and a dependency-free local preview server. |
| `README.md`, `docs/english-journal.md` | Setup, implementation and verification notes. |

## Verification

Run `node --test tests/*.test.js` (or `npm test` when npm is installed). Run a local preview using `node scripts/dev-server.js` or `npm run dev`. To supply local credentials, create an ignored `.env.local` and use `node --env-file=.env.local scripts/dev-server.js` on a compatible Node version. The preview server exposes only known public assets and `/api` handlers; it does not serve `.env`, `.git`, server source or tests.

The database test is optional for ordinary runs. It executes the real migration and tests RLS with separate database roles against an isolated PGlite PostgreSQL runtime. Install `@electric-sql/pglite` into a separate scratch/test location and set `PGLITE_MODULE_PATH` to its absolute `dist/index.js` path. No PGlite code is imported by the deployed application.

Validated locally with the optional PostgreSQL suite enabled: **28 tests passed, 0 failed, 0 skipped**. Checks cover creation/draft saving, input/schema validation, original preservation, response refusals and malformed output, password sign-in/validation/failures, password-field clearing, rejection of removed signup/email-code actions, authentication/cookies/refresh, cross-origin rejection, user isolation, stale edits, delayed reviews, deletion, history, review caching, quota retention after deletion, window expiry, local recovery and conflicts across reloads. All three existing article/admin tests also pass.

Earlier browser QA used the actual UI and API handlers with a disposable local PostgreSQL database and simulated Auth/OpenAI services. Verified desktop and mobile layout (390 × 844 viewport, no horizontal overflow), saving, structured review display, copy, My Vocabulary, history totals/search, provider failure and draft recovery. The replacement password login is covered by server and client regression tests. Live Supabase authentication and paid OpenAI generation were not exercised.

## Remaining limits

- Production integration needs the existing migration, server configuration and an approved rollout. If the journal migration was already applied, do not run any new SQL for the password-login change. A push to a Vercel-linked production branch may automatically start deployment; check that deployment's status before using the feature.
- My Vocabulary keeps its existing device-local storage behavior. It does not become account-synced through this feature.
- Recovery drafts are plain text on the current device, scoped by account; signing out hides journal content but retains unfinished recovery drafts for that same account. Use a trusted device for sensitive writing.
- Live Supabase password authentication/REST access, actual OpenAI model output quality, and deployment duration limits still need staging verification with real configured services. Local tests use real PostgreSQL semantics but simulated external services.

API references: [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses), [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords), [Admin-created confirmed accounts](https://supabase.com/docs/reference/javascript/auth-admin-createuser), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
