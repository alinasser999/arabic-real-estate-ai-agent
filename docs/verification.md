# Verification and handoff

Verified locally on Node.js v24.16.0:

| Check | Result |
|---|---|
| `npm test` | 87 tests passed in 11 files, including voice, RAG, conversational search and Gemini/Groq fallback regressions |
| `npm run typecheck` | Passed |
| `npm run build` | Passed |
| `npm run smoke` | Passed: actual localhost HTTP health, property read, confirmed write, restart persistence, update deduplication |
| `npm audit` | 0 known dependency vulnerabilities at verification time |

Independent source review identified authorization races, uncertain send retries, queue serialization, embedded protected text, unsafe schema mappings, invalid numeric cells, startup cleanup, report visibility and export expiry issues. Fixes are covered by local tests; five explicit reproduction tests were observed failing before the fix pass. Further regression coverage caught and fixed fixture resurrection on restart and authorization revocation immediately before a write.

The initial automated suite used no actual Telegram token, OpenRouter key, Google credentials/schema, or deployed PostgreSQL service. Subsequent operator-authorized setup connected Telegram and a free OpenRouter model for fictional-data testing. No real company spreadsheet or deployed PostgreSQL service was connected. No Git repository, commit, push or production deployment was created.

## Operator inputs still required

1. Company-controlled Telegram bot token, stored locally/server-side as `TELEGRAM_BOT_TOKEN`, never in chat.
2. Trusted Telegram user ID for initial director, verified outside the bot.
3. OpenRouter key for flexible natural-language mode; offline demo is deliberately limited.
4. Actual approved spreadsheet map and Google credentials/folder only when moving beyond fictional data.
5. Production PostgreSQL/HTTPS configuration and completion of `docs/acceptance.md` before production use.

Live Egyptian Arabic/Franco quality, true Telegram delivery, Google locking under actual owner/group permissions, PostgreSQL deployment, and backup restoration remain unverified. Automatic Google writes remain off by default. Manual edit coverage remains explicitly best effort as accepted by the user.

Voice increment: Telegram voice-message normalization and sendVoice, optional isolated speech provider, authorized transcription, written-only mutation confirmation, AI-generated disclosure, filtered on-demand spoken responses, and temporary audio cleanup are locally tested with fake audio/providers. Speech remains disabled unless configured with a separate API key. No real voice recognition, voice quality, paid speech request or live Telegram voice delivery has been verified.

RAG increment: staged knowledge ingestion, ACL-filtered retrieval, Arabic/English lexical ranking, optional embedding/cosine fusion, source versioning/revocation, extractive citations, company/domain separation, privacy gating independent of inventory, and conversation follow-up/delivery race checks passed locally. Independent review findings were reproduced with failing tests and addressed. `npm run rag:eval` passed four curated glossary Recall@3 cases and two abstention cases; this small fixture evaluation is not proof of production retrieval quality. Dense embeddings are exercised with fake vectors; no paid embedding or actual company knowledge corpus was used. `knowledge/glossary-demo.json` is not auto-published; a verified manager must approve its import, and actual company policies still need approved sources.

Conversational quality fix: Reproduced the employee's five-million-budget utterance against the former live free model. It correctly extracted the budget but then requested details for every already-delivered search hit, triggering the tool-step limit. Regression coverage now verifies Arabic property cards, explicit applied-budget summaries, descending budget proximity, exact-price ranges, Arabic project/type aliases, omitted-budget rejection, redundant detail suppression and rejection of fabricated final price summaries.

Compared the former model with `nvidia/nemotron-3-ultra-550b-a55b:free` using synthetic Egyptian greeting, search-filter extraction and search-follow-up cases. The alternative extracted maxPrice=5000000 and minArea=150 correctly, and completed an actual sandbox replay of the employee utterance without duplicate details. It is the configured free model now; these few cases do not establish universal model superiority or production language quality. The current Telegram service was restarted with fictional inventory and the new model. Google Gemma candidate evaluation did not complete and is not scored as worse.

2026-11-16 Gemini/Groq increment supersedes the configured-on-disk model selection above: added `MODEL_PROVIDER=gemini_groq`, fixed Gemini 3.8 Flash primary and Groq GPT-OSS-120B fallback. 21 new tests cover transient/quota routing, cooldown/recovery, invalid credentials/outputs, signature preservation, provider pinning for tool loops, eight concurrent contexts and one-time confirmed writes after fallback. Full suite: 87/87; fresh typecheck, build and local HTTP/restart smoke passed. Tests use fake HTTP responses, never actual provider keys. `npm run model:check` correctly reports not-ready because the new keys/free-account acknowledgement have not been supplied. Existing Telegram worker was not restarted; it retains its previous loaded configuration. The local `.env` is prepared for the new mode but intentionally fails closed on a fresh start until completed. Actual API access, tool-schema compatibility, provider account tiers and Egyptian quality remain unverified. No paid request or remote account setting change was made. Setup and billing limitations: `docs/free-model-setup.md`.

2026-11-16 external property-search increment: replaced the unused Brave Web Search adapter with Tavily Search, restricted to approved Egypt property domains, five results, advanced ranking, and no raw page extraction/images. The backend filters non-HTTPS/unapproved links, redacts phone/email/private-contact text, previews the exact query, requires a confirmation click, sends each result separately, never stores results in the inventory, and caps app usage at 450 searches per UTC month. Tavily credentials are optional; the source-terms approval gate defaults off. `npm test` passes 110 tests, and the fresh typecheck/build pass. The API adapter uses mocked responses only: no Tavily key was used, no external search API request was made, and the Telegram worker was not restarted. Live search remains pending a company-owned free-plan key, pay-as-you-go disabled, source-access review, and worker restart.


2026-11-16 local voice increment: added a CPU-only `faster-whisper` worker and Telegram voice-to-text configuration, using Python in a project-local virtual environment. Dependency installation and `small` model download/loading completed locally. Audio remains local to the worker; transcription text is still sent to the configured conversation model. Automatic voice replies are disabled in the documented setup. Live Telegram transcription remains pending because no voice sample was supplied and the running Telegram process was not restarted. Gemini and Groq keys are blank and the free-tier acknowledgment is false, so the current `.env` cannot safely start a fresh worker. Typecheck and build passed; no tests were run for this increment.


2026-11-16 operator setup continuation: the operator confirmed Gemini and Groq are on Free Tier; `MODEL_FREE_TIER_CONFIRMED=true` is set locally. `npm run model:check` passed as a local configuration check only; it makes no provider request and does not independently verify account billing or key validity. Telegram worker was gracefully restarted and logged `telegram/fictional/gemini_groq`. No live model inference or user-message test was performed. Natural owner mentions are captured locally and redacted before transcript/model input; `/owner` remains optional. Typecheck/build passed after this change. The active conversation chain remains Gemini -> Groq; OpenRouter is not wired in as a third fallback. Real company data remains disabled.
