# Source-led content generation

Ordinary browsing never regenerates a lesson. Content Studio creates a persistent `generate` job containing the article/topic, selected source IDs, scope and reading level. Scopes: article, paragraph, level, vocabulary, quiz, translation and case. A new topic can generate its initial complete article; partial regeneration requires an existing version.

Run the separate worker only after approving the provider use/cost:

```powershell
node scripts/docking/worker.mjs --allow-paid --max-jobs 1
```

Default one job; hard maximum ten per invocation. The SQL/local worker reserves generation usage (default three rolling-24-hour requests per editor), leases jobs for ten minutes and bounds attempts to three. Provider errors leave a failed job and preserve earlier versions. Pending work persists when the browser closes. Inspect job failure, correct the cause and queue a new bounded request; no automatic infinite retry is installed.

The provider receives authorised source OCR and current article context; tutor image requests also send the selected optimised image. Generation returns strict structured JSON, then validates source/image IDs, bilingual levels, meaningful vocabulary, questions and labelled fictional scenarios. Unsupported numeric technical criteria are rejected conservatively. The model can still make mistakes; validation is not technical review.

Every generation creates a new `needs_verification` version. Old versions are immutable and remain available. Partial regeneration preserves unrelated sections. Review factual consistency across all levels after editing. A new vocabulary definition never silently overwrites an existing entry. Costs depend on the configured provider model and token usage; no provider request was made during implementation QA. The current generation implementation requests the complete structured article even for partial merge scopes, so partial editing is not promised to be cheaper.

`DOCKING_OPENAI_MODEL` overrides the shared model. Use an account-supported model with structured outputs and vision if enabling image tutoring. Default tutor allowance is ten per user per rolling 24 hours. Provider failures can consume a reserved quota slot; quotas are protective request limits, not a billing ledger.
