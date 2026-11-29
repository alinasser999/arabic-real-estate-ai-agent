# Architecture and authorization boundaries

## Modules

`src/engine.ts` orchestrates durable inbox/outbox and per-employee message order. Different employees may execute model/tool reads concurrently; `Tools.confirm` serializes mutations. One worker per database is enforced by a local lock or a PostgreSQL session advisory lock. Inbound work is separate from bounded outbound draining so Stop can cancel queued results.

`src/server.ts` also serves the management-only Arabic dashboard and same-origin APIs. `src/admin-auth.ts` resolves short server-side sessions to current director/deputy records; every dashboard API reloads role and active state. `src/admin-service.ts` routes employee, memory, field-policy, knowledge and transcript actions through the same typed Tools/Knowledge services and records transcript reads before returning text. `src/admin-workflows.ts` drafts finite workflow plans, validates a strict allowlist, tests only against fictional fixtures, and exposes published role-filtered tools to Telegram. The browser uses DOM text nodes for stored/user-authored content and has no database/provider credentials.

`src/tools.ts` validates every tool call and owns confirmations and business policy. `src/inventory.ts` is the fictional inventory; `src/google.ts` implements the real Sheets/Drive boundary. `src/telegram.ts` implements the official Bot API. `src/model.ts` handles OpenRouter or a limited offline demo model.

## Database boundaries

SQLite is local-demo persistence, not a second live source of company inventory. Google mode uses PostgreSQL control metadata and Google Sheets inventory. PostgreSQL tables are created in the private `leader` schema, not Supabase's public API schema; PUBLIC receives no schema access. Do not add `leader` to PostgREST exposed schemas or grant anon/authenticated access. Runtime database credentials belong only on the server; no browser client or direct SQL tool is exposed to the model.

Tables: employees/identities/enrollments, inbox/outbox, pending/audit/changes/baselines, sessions/transcripts, captures/media/media_approvals, memory_versions/policies, dashboard_accounts/dashboard_sessions/dashboard_login_attempts, admin_workflows/admin_workflow_versions, settings/tombstones. `demo_inventory` is used only in fictional mode. Schema creation is idempotent and additive; production runs `npm run admin -- migrate` explicitly before starting the app. Future schema changes need versioned migrations; this initial schema does not rewrite an existing production system.

## Role policy

| Role | Inventory read/write | Owner/private fields | Management tools |
|---|---|---|---|
| director | All authorized inventory | Yes | Yes |
| deputy | Same administrative scope after explicit enrollment | Yes | Yes |
| hr | Public inventory operations | Only explicit `contacts.read` grant | No |
| broker | Available inventory, confirmed nonprivate writes, archive and explicit permanent delete | Write-only capture at creation; never retrieval | No |

Archived records are retrievable by management only. Broker change reports show available properties' safe price deltas, not full archived/deleted snapshots. Employee identity comes from trusted transport IDs. Name, username and model statements never authorize an operation.

## Request and delivery security

An authorization stamp is bound to the original request. Model continuations, tool calls, confirmation and enqueue/delivery require matching current authorization. Role changes invalidate old context and pending confirmations; queued messages are cancelled when their stamp changes. A reply generated while a user was an admin cannot be relabelled as a broker reply after downgrade.

Known protected owner values and phone patterns are stripped from broker public text projections, including values pasted into wrong columns. Detection of arbitrary unknown personal data in free text is not a mathematical privacy guarantee: prelaunch data classification and approved photo review remain required. Natural owner mentions with a phone number are intercepted in the private Telegram handler, stored in the short-lived capture record, and removed from transcripts/model input before the remaining property description is processed. The `/owner` step-by-step capture remains an optional fallback. Public photos require explicit management approval before broker retrieval.

## Mutation state machine

`pending -> executing -> committed | failed | uncertain`, or `pending -> cancelled | expired`. A confirmation belongs to exactly one employee/channel and preview, expires after five minutes, and is claimed atomically. Spreadsheet fingerprints use canonical key order. No write happens without an intent audit; success requires verified readback and audit outcome.

Real Google writes additionally require preflight-approved protection. The adapter protects the tab briefly to prevent row relocation, rejects header/code drift, preserves formulas and unsupported columns, and removes only its own protection. Spreadsheet ownership/group exceptions must be proven operationally; this is not a transactional CAS offered by Sheets.

Restart quarantines interrupted actions rather than replaying uncertain external mutations. A mutating Telegram send with transport uncertainty is quarantined instead of retried. Explicit rate-limit rejection can retry; a successfully sent message is not retried merely because transcript storage/cleanup later fails. Remaining messages preserve queue order; `/stop` dismisses queued/uncertain outgoing work without claiming already-delivered messages were recalled.

## Knowledge retrieval

`src/knowledge.ts` stores approved knowledge revisions/chunks in the private control schema. It does not duplicate live property records. The ingestion CLI accepts reviewed JSON manifests; management chat tools publish/revoke after confirmation. A staged revision becomes visible only after a compare-and-swap activation. Access classification and active version are applied in SQL before ranking; retrieval is lexical by default with an optional embedding adapter. Knowledge answers are exact excerpts with source identifiers, not unsupported policy synthesis. Company questions require company-classified sources, and glossary fixtures are demo-only.

Source revocation/expiry is rechecked after retrieval, before each model request and before delivery. Prior source content is excluded from ordinary model history; a short-lived query/authorization marker supports fresh retrieval on follow-up. Real knowledge has a separate privacy approval gate, independent of inventory mode. See `docs/rag-design.md` for limits and acceptance boundaries.

## Retention details

30-day sanitized transcripts, 24-hour active conversation reference, five-minute confirmations, 24-hour draft/media cleanup, 12-month audit/change retention. Export expiry is independent of inventory availability. Google/Drive outages can prevent remote deletion: these are cleanup failures to alert and retry, never evidence of completed deletion. Backups/restore and live channel delivery require operator acceptance.

## Management dashboard

The dashboard is a separate identity from Telegram and accepts only active director/deputy records. Temporary passwords are entered through the operator CLI, hashed with scrypt, and rotated on first login. Sessions are opaque server-side tokens in HTTP-only SameSite cookies, limited to eight hours absolute and 30 minutes idle; mutations require same-origin plus CSRF token checks. Production cookies require HTTPS. Management selected button confirmation without TOTP/password re-entry; this leaves residual risk if a manager's active session is stolen.

Employee enrollment and role/permission changes are previewed and confirmed. The director alone can assign management roles or `contacts.read`; suspension clears sessions, pending payloads and queued/uncertain outbound payloads. Memory and knowledge changes use the existing confirmation path. Workflow plans are strict JSON over registered property tools, reject private contact fields and arbitrary code, allow at most one mutation, and execute every step using the caller's current permissions. A write still stops for the normal property preview/confirmation. Workflow tests use only hardcoded fictional fixtures and have no inventory/database write path. See `docs/admin-dashboard-setup.md`.
