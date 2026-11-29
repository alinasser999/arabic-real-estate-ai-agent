# Arabic Real-Estate AI Agent

A Telegram-first AI assistant for a real-estate brokerage. It understands Egyptian-dialect Arabic, searches and edits property inventory under role-based permissions, and answers from approved company knowledge. Every write goes through a human confirmation step. The demo runs on fictional inventory with no company accounts required.

[![CI](https://github.com/alinasser999/arabic-real-estate-ai-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/alinasser999/arabic-real-estate-ai-agent/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)
![Tests](https://img.shields.io/badge/tests-768%20passing-brightgreen)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)

> Arabic version: [README.ar.md](README.ar.md)

## What it does

- **Natural Arabic inventory search.** Employees ask in Egyptian Arabic for units by project, price, area, bedrooms, phase or sale/rent, and get sorted, limited results (for example the cheapest or newest unit).
- **Add and update properties with confirmation.** The agent previews each change and applies it only after an explicit confirmation that expires after five minutes. Archive is the default; permanent delete needs an exact phrase and a second confirmation.
- **Role-based access.** Four roles (`director`, `deputy`, `hr`, `broker`) are enforced by server-side tools. Owner contact fields are hidden from brokers, and the model cannot grant itself permissions.
- **Voice notes.** Telegram OGG/Opus voice messages are transcribed (locally with faster-whisper, or with OpenAI as an option) and then pass through the same agent and permission checks.
- **Grounded knowledge answers (RAG).** Answers cite excerpts from approved company or glossary documents with versioned sources. Revoked or expired sources are excluded before delivery.
- **Management dashboard.** An Arabic admin web UI at `/admin` with server-side sessions, CSRF protection, employee enrollment and role changes.
- **Data protection.** Owner names and phone numbers are stripped from broker-facing text, and tracing exports only metadata. Knowledge content is treated as untrusted data and cannot change permissions or tool contracts.

## Architecture

```mermaid
flowchart LR
    TG["Telegram Bot API"] -->|"webhook or polling"| FX["Fastify server<br/>src/server.ts"]
    DASH["Admin dashboard /admin"] --> FX
    FX --> ENG["Engine<br/>durable inbox/outbox, per-employee order"]
    ENG --> LLM["Model adapter<br/>tool-calling with provider fallback"]
    LLM -->|"tool calls"| TOOLS["Tools<br/>validation, policy, confirmations"]
    ENG --> SPEECH["Speech<br/>voice note transcription"]
    TOOLS --> SHEETS["Google Sheets / Drive<br/>inventory source"]
    TOOLS --> DB["SQLite (demo)<br/>PostgreSQL control schema"]
    TOOLS --> RAG["Knowledge RAG<br/>approved documents"]
    ENG -.->|"metadata only"| LF["Langfuse / OpenTelemetry"]
```

Key boundaries (see [docs/architecture.md](docs/architecture.md)):

- Employee identity comes from trusted transport IDs, never from names or model output.
- An authorization stamp is bound to each request. Role changes invalidate pending context and confirmations.
- A single worker per database is enforced with a local lock or a PostgreSQL advisory lock.
- Restarts quarantine interrupted external writes as `uncertain` instead of replaying them.

## AI engineering highlights

- **Tool-calling with confirmation gates.** The model proposes tool calls; `src/tools.ts` validates every call and owns business policy. Mutations follow `pending -> executing -> committed | failed | uncertain`, are claimed atomically, and succeed only after a verified read-back and audit entry.
- **Model provider fallback chain.** The free-tier chain is NVIDIA NIM, then Groq, then OpenRouter `:free` models. Quota, transient and connection failures move to the next provider. Real-data use is gated: the config refuses real data unless a paid model is explicitly privacy-approved.
- **RAG design.** Only approved documents are indexed, never live inventory or conversations. The pipeline normalizes Arabic, chunks with overlap, ranks with BM25 (plus optional embeddings fused with reciprocal-rank fusion), and activates new revisions atomically. Answers return exact excerpts rather than unsupported synthesis. Details in [docs/rag-design.md](docs/rag-design.md).
- **Evaluation.** Four layers: a unit and integration suite (vitest), promptfoo-based agent evaluation and red-team scripts, a 48-case conversation benchmark with a live run, and a Python speech-recognition evaluation pipeline with WER/CER and critical-slot scoring.
- **Observability.** Optional Langfuse tracing over OpenTelemetry. The exporter allows only pseudonymous, metadata-level fields (no prompts, transcripts or owner data), is limited to loopback URLs, and is refused in production.

### Evaluation-driven iteration

The latest recorded live run of the 48-case Arabic conversation benchmark (2026-11-17) passed 24 of 48 cases overall and 20 of 44 critical cases. That run came before a later fix that has not yet been re-run live. A separate demo-model harness check passed 31 of 48; it exercises the engine and tools only and is not a measure of language-model quality. Full results are in [docs/conversation-benchmark-2026-11-16.json](docs/conversation-benchmark-2026-11-16.json).

## Tech stack

| Area | Technologies |
|---|---|
| Language and runtime | TypeScript, Node.js 24 (ESM) |
| HTTP server | Fastify 5 |
| Validation | zod 4 |
| Storage | SQLite (local demo), PostgreSQL via `pg` (control schema) |
| Inventory and files | Google Sheets and Drive (`google-auth-library`), `fflate` for XLSX |
| Messaging | Telegram Bot API (official), polling or webhook |
| LLM providers | NVIDIA NIM, Groq, OpenRouter (free-tier chain; paid only with approval) |
| Speech | faster-whisper (local, Python), OpenAI transcription/TTS (optional) |
| Observability | Langfuse, OpenTelemetry SDK |
| Testing and evals | vitest 4, promptfoo, Python `unittest` for speech metrics |
| Tooling | tsx, tsc, npm scripts |

## Quick start

This runs the mock channel with fictional data and no external accounts.

Requirements: Node.js 24 and npm.

```powershell
npm ci
Copy-Item .env.example .env
npm run admin -- enroll mock 100 director-1 director "Demo Director" --verified-outside-channel
npm run mock -- 100
```

Sample prompts in the simulator: `هات الشقق تحت ٥ مليون` ("show apartments under 5 million"), `هات تفاصيل M-01` ("details for M-01"), `ابعت صور M-01` ("send photos of M-01"), `اديني تقرير المخزون` ("give me the inventory report").

The default model provider, `MODEL_PROVIDER=demo`, is a limited offline parser and does not understand free-form language. To try natural conversation, configure a free provider as described in [docs/free-model-setup.md](docs/free-model-setup.md). Default property images are placeholders.

For a Telegram bot, a real token, and the enrollment flow, see the Telegram section of [README.ar.md](README.ar.md) and [docs/admin-dashboard-setup.md](docs/admin-dashboard-setup.md). Keep tokens in local `.env` only.

## Testing and evals

Commands from `package.json`:

| Command | Purpose |
|---|---|
| `npm test` | Unit and integration tests (vitest) |
| `npm run typecheck` | TypeScript type check without emitting |
| `npm run build` | Compile to `dist/` |
| `npm run smoke` | Smoke test script |
| `npm run diagnose` | Prints channel and config status without secrets |
| `npm run model:check` | Checks free-model config locally (no network request) |
| `npm run eval:agent` | Agent evaluation script (`scripts/evaluate-agent.ts`) |
| `npm run eval:agent:live` | Same script with `--live`, which calls configured model providers (requires keys) |
| `npm run rag:eval` | RAG retrieval evaluation |
| `npm run kb -- <command>` | Knowledge ingestion and management CLI |
| `npm run speech:eval:unit` | Python unit tests for the speech metrics |
| `npm run speech:generate` | Generate the synthetic speech corpus |
| `npm run speech:eval` | Run the speech recognition benchmark |

Test status in this repository: 768 tests across 89 files, all passing. The tests use fake modules and stub transports; they do not prove Telegram delivery, a company spreadsheet layout, or a production PostgreSQL setup. Live acceptance scenarios are in [docs/acceptance.md](docs/acceptance.md).

## Deployment

The agent targets a Linux VPS run by systemd.

- `deploy/leader-agent.service` is the systemd unit.
- `deploy/linux/` contains bootstrap, deploy, data-migration and tunnel scripts. `deploy/windows/` has Task Scheduler scripts for a local Windows host.
- Production settings: `NODE_ENV=production`, a PostgreSQL `DATABASE_URL`, one worker, and HTTPS in front of Fastify through a reverse proxy. The server binds to loopback.
- Run `npm run admin -- migrate` before starting. Use a migration account, and a separate runtime account with only the required privileges.
- Use webhook mode with `PUBLIC_BASE_URL` and a secret token, or polling; never both.

Step-by-step procedures, recovery and the incident playbook are in [docs/operations-runbook.md](docs/operations-runbook.md) and [deploy/linux/README.md](deploy/linux/README.md).

## Project structure

```text
.
├── src/              Application: engine, tools, server, model adapters, Telegram, Google, RAG, speech
├── tests/            Vitest suites (89 files)
├── docs/             Architecture, RAG, observability, setup guides, runbook, benchmark results
├── deploy/           systemd unit, Linux and Windows deployment scripts
├── config/           Sheet column map (example and local copy)
├── knowledge/        Demo glossary and sheet guide used by the knowledge CLI
├── evals/            Evaluation datasets (agent, follow-ups, red-team, RAG cases)
├── scripts/          CLI, evaluation, diagnostic and speech scripts
├── speech-eval/      Synthetic Arabic speech phrases for ASR comparison
├── speech-eval-tests/ Python unit tests for the speech evaluation
├── integrations/     Google Apps Script edit tracker and speech integration
└── package.json      npm scripts and dependencies
```

## Known limitations

- Demo data is fictional. The Google Sheets and Drive path has not been validated against a real company file.
- Egyptian-dialect understanding is not yet validated in live conditions. The benchmark results above are the current evidence.
- Free hosted model APIs are for prototyping only and must not receive confidential client, owner or company data.
- The speech comparison corpus has not been fully generated or run in this checkout, so no WER or latency results are reported.
- WhatsApp is not enabled. Telegram is the only live channel.
- Message delivery is not exactly-once. Ambiguous sends are marked `uncertain` for manual review.
- Knowledge answers are extractive. Multi-source synthesis is not enabled.

## Data and privacy note

Company-specific data, credentials and identifiers were replaced with placeholders. The project runs on fictional demo inventory by default. The brand name "Acme Realty" is a placeholder.

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 Ali Nasser.
