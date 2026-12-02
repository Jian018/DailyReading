# ScrollMind Marine — implementation status

Implemented on `feature/marine-docking-centre`, independently of the public reader and English Journal. No production database migration, private cloud import, paid generation or production deployment was performed for this feature. Code is isolated on the feature branch for review; private learning materials are outside Git.

## Delivered

- Direct private `/docking` application with nested-route refresh, no homepage entry, responsive layout and noindex directives.
- Existing Supabase password session plus explicit Marine membership; private image proxy and storage policies.
- English-first B1/B2/C1/Professional reader, Chinese modes, scrolling, reading preferences, device speech, bookmarks, saved position and reading time.
- Contextual dictionary, vocabulary scheduling, server-scored quizzes, distinct reading/mastery statistics and source-linked tutor with optional image input.
- Editorial topic/module/dictionary/reference management, immutable article versions, quiz review, staged publication, private upload tickets and durable bounded processing jobs.
- Private local library: 41 preserved photographs, 78 identified pages, 382 assets, 12 modules, 10 editorial pilots × four levels, 80 terms and 30 questions. Pilots remain `needs_verification`.

## Scope still open

The target of approximately 100 reviewed articles and 500–800 terms has **not** been reached. Source and bilingual editorial review should approve the first ten before expansion. No complete engineering validation or automatic figure segmentation is claimed. 211 automatic crops remain candidates; supplied images retain book curvature. Current textbook edition is unidentified. Missing pages are 1–6 and 40–41.

Future PDF uploads require the optional PyMuPDF worker dependency; uploaded material is validated/extracted privately, then needs OCR, classification and explicit import. No unattended cloud OCR/worker service has been provisioned. Production Supabase integration, real provider responses, deployment build and production smoke testing remain pending configuration/approval.

## Changes and dependencies

Existing modifications: `.env.example`, `.gitignore`, `vercel.json`, `scripts/dev-server.js`. New application: `marine/`, `api/docking.js`, `lib/docking-*.js`. New migration, tools, tests and these documents. Public `index.html`, `app.js`, `content.js`, `style.css` and Journal implementation are unchanged.

No new Node application dependency. Node 20+ serves the existing buildless app. Offline image processing requires Python and Pillow; local Windows OCR uses built-in WinRT English OCR. Optional PDF processing uses PyMuPDF. Database tests use an externally supplied PGlite path; no test runtime is bundled into production.
