# Hotelia

[Français](README.md) · **English**

Hotelia (French *hôtel* + *IA*, AI) is an AI assistant for hotel teams, general managers and
owners of a large multi-brand hotel group: a web app (Next.js, PWA) and a mobile app (Expo, iOS
and Android) on one shared API, with AI agents that propose actions a human approves.

> **Personal showcase project.** Hotelia is a concept, **not affiliated with Accor** or any
> other hotel group. All data (hotels, brands, guests, reviews) is **100% fictional**. No logo
> or brand identity of a real group is used.

## Contents

- [Why](#why)
- [Project status](#project-status)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Free first](#free-first)
- [Quick start](#quick-start)
- [Switching LLM provider](#switching-llm-provider)
- [Security choices](#security-choices)
- [Testing and CI](#testing-and-ci)
- [Documentation](#documentation)
- [License](#license)

## Why

Hotel staff spend time looking up procedures in hundreds of pages of brand standards,
answering reviews, handling incidents (overbooking, breakdowns, deliveries) and filling in
reports. Hotelia targets these tasks with three principles:

- **the AI proposes, a human approves**: no side-effecting action without approval;
- **calculations are done in code** (forecasts, compensation, aggregates), not by the LLM;
- **everything runs on free tiers**; switching LLM provider is a configuration change, not a
  code change.

### The 6 pillars

| Pillar | For whom | Features |
|---|---|---|
| 1. Knowledge and languages | front desk, new hires | procedures assistant (RAG), training, front-desk interpreter |
| 2. Guests and loyalty | general manager | loyalty briefing, review replies, overbooking management |
| 3. Operations | front desk, housekeeping, GM | breakdowns from a photo, stock, breakfast waste reduction, voice report, delivery check, room inspection |
| 4. Insights and data | owner, GM | dashboard, natural-language questions on data (text-to-SQL), weekly report |
| 5. Agentic distribution | GM, group | "AI-readable" listing audit, third-party AI agent booking through MCP, copilot inside Claude or ChatGPT |
| 6. AI platform | everyone | orchestrator, proactive agents, approval queue, multi-provider, security, observability, offline mode, agent control room, generative UI |

Scenarios (French): [`docs/FONCTIONNALITES.md`](docs/FONCTIONNALITES.md) ·
specification (French): [`docs/SPEC.md`](docs/SPEC.md).

### The 5 users (demo accounts)

| Persona | Role | What they do |
|---|---|---|
| Léa, receptionist (hotel AUR-LYS-01) | `staff` | asks questions, welcomes guests, reports issues |
| Nadia, receptionist (hotel AUR-LYS-01) | `staff` | same; second `staff` account |
| Marc, hotel general manager (hotel AUR-LYS-01) | `gm` | receives the AI proposals and approves them |
| Sophie, owner of several hotels (portfolio of 5 hotels) | `owner` | follows results, read-only |
| Admin | `admin` | manages AI models and security |

## Project status

> **Change of direction (17 December 2026).** The project now follows **Spec Kit** and targets a
> **100 % AWS microservices** architecture: Kafka, Amazon Bedrock as the only model provider,
> Bedrock AgentCore, deployment on managed AWS services. Rules and their rationale are in the
> constitution ([`.specify/memory/constitution.md`](.specify/memory/constitution.md), French).
> The rest of this README still describes the current code (single API, free multi-provider LLM
> layer); it will be rewritten at the end of spec 001, which performs the migration.

**Phases 0 and 1 done: foundations, multi-provider LLM layer and fictional data.** The business features of pillars 1
to 5 are **planned**: see [`docs/ROADMAP.md`](docs/ROADMAP.md) (French; phase 2: procedures
assistant, phase 3: reviews and approval queue, phase 4: MCP server
and orchestrator, and so on).

What works today:

| Component | Content |
|---|---|
| Web (`apps/web`) | Next.js + Tailwind + shadcn/ui + TanStack Query; sign-in screen, role-based home (name, role, visible hotels), session kept on reload, sign-out; French UI strings in a dictionary ready for English |
| API (`apps/api`) | NestJS 12 (ESM, Express 5): `/auth/login`, `/auth/refresh`, `/auth/logout`, `/me`, `/hotels`, `/admin/users` (admin only), `/health`; OpenAPI docs at `/docs` |
| Authentication | Custom JWT: 15-minute access token, 7-day refresh token with rotation and reuse detection, argon2 password hashes, role guard, rate limiting on `/auth/*` |
| API contract | OpenAPI 3.1 generated from the Zod schemas in `packages/shared`; typed client `packages/api-client` (openapi-typescript + openapi-fetch) used by the web app, no hand-written `fetch` |
| Data (`packages/db`) | Drizzle ORM: users, hotels, owner portfolios, refresh tokens; `drizzle-kit` migrations; seed of the 12 fictional hotels, Sophie's portfolio and the 5 demo accounts |
| Fictional data (`packages/fixtures`) | deterministic generator of 100% fictional data: `generateDataset({ seed, anchorDate })`. It produces 3 brands and 12 hotels (4 of them neighbours), members, rooms, availability and bookings (with overbooked nights), reviews (6 of them trapped), tickets, stock and orders, 12 months of breakfast and waste data with weather, hotel listings for the 5.1 audit, 15 procedure PDFs, 4 delivery note images, 20 voice reports (text) including 6 audio recordings, and photos (4 breakdowns, 6 rooms). Details below |
| LLM (`packages/llm`) | 7 roles (`router`, `agent`, `vision`, `judge`, `embedding`, `rerank`, `stt`); profiles `free` (default), `local`, `mixed`, `bedrock`; per-role override; capability check at startup; fallback chains across free providers; per-provider rate limiter; remaining quota with its source; record / replay; Zod structured output; Langfuse traces; `pnpm llm:check` |
| Architecture guardrails | ESLint rules: provider SDKs forbidden outside `packages/llm/src/providers/`, Langfuse and OpenTelemetry forbidden outside `tracing.ts`, `@hotelia/llm` forbidden in client apps (tested in `tooling/eslint`) |
| CI | GitHub Actions: format, lint, typecheck, tests, API client freshness check, web build; no API key |

Not wired yet: the API does not call an LLM yet (first use in phase 2, procedures assistant).
Qdrant, Redis and Mailpit are started by Docker Compose; only Redis is used so far (provider
quota counter).

## Screenshots

Phase 0: sign-in and the general manager's home. **Note: the sign-in screenshot dates from phase 0 and shows 4 accounts; there have been 5 since phase 1 (Nadia was added).** A web and mobile demo GIF is planned for
phase 15. The UI is in French.

| Sign-in | Marc's home (`gm`) |
|---|---|
| ![Sign-in screen listing the 4 demo accounts](docs/assets/phase0-login.png) | ![GM home: role, hotel, upcoming features](docs/assets/phase0-home-gm.png) |

## Architecture

Current state (phase 0). Dashed lines are planned, not wired yet.

```mermaid
flowchart LR
  browser["Browser"] --> web["apps/web<br/>Next.js"]
  web -- "/api/* (rewrite, same origin)" --> api["apps/api<br/>NestJS"]
  api --> pg[("PostgreSQL<br/>Drizzle")]
  api -.->|"phase 2"| llm["packages/llm<br/>roles and profiles"]
  check["pnpm llm:check"] --> llm
  llm --> redis[("Redis<br/>quota counter")]
  llm --> free["Free providers<br/>Gemini · Groq · Mistral · OpenRouter"]
  llm -.-> opt["Options<br/>local Ollama · Claude on Bedrock"]
  llm -.->|"OpenTelemetry"| langfuse["Langfuse Cloud<br/>(Hobby)"]
  api -.->|"phase 2"| qdrant[("Qdrant")]
```

The browser never calls the API directly: Next.js rewrites `/api/*` to NestJS. The refresh
cookie therefore stays first-party (Safari and installed PWAs keep it) and no CORS rules are
needed. No LLM provider key exists on the client side: every AI call will go through the API.

### Repository layout (what exists today)

```
apps/
  api/          NestJS: JWT auth, RBAC, OpenAPI (/docs), health
  web/          Next.js: sign-in, role-based home, Vitest and Playwright tests
packages/
  shared/       shared Zod schemas (auth, API responses)
  api-client/   typed client generated from OpenAPI
  db/           Drizzle schema, migrations, hotel and demo account seed
  fixtures/     fictional data generator, PDFs, images, audio (see below)
  llm/          multi-provider LLM layer (the only way to reach a model)
tooling/        tests of the ESLint architecture rules, database test environment
docker/         Postgres init scripts, self-hosted Langfuse configuration
docs/           features, specification, roadmap, costs (French)
.github/        CI workflow
docker-compose.yml   Postgres, Qdrant, Redis, Mailpit (+ optional Langfuse profile)
```

`apps/mobile`, `apps/worker`, `apps/mcp-server`, `packages/agents`, `packages/rag` and the other
packages described in the spec arrive with their phases.

## Free first

The project is built and demoed for **€0**. The `free` profile is the default and every phase
is accepted with it. AWS (Bedrock, AgentCore, EventBridge) is never required. Details of each
offer: *(rule replaced on 17 December 2026: see the constitution and
[`docs/COUTS.md`](docs/COUTS.md), French.)*

### `free` profile

| Role | Primary model | Fallback |
|---|---|---|
| `router` (routing, classification) | `groq:openai/gpt-oss-120b` | `google:gemini-3.5-flash-lite` → `mistral:ministral-8b-latest` |
| `agent` (business agents, RAG) | `google:gemini-3.5-flash-lite` | `google:gemini-3.8-flash` → `mistral:ministral-8b-latest` → `groq:openai/gpt-oss-120b` ¹ → `openrouter:google/gemma-4-31b-it:free` |
| `vision` (photos) | `google:gemini-3.8-flash` | none by default (`LLM_VISION_FALLBACKS`) |
| `judge` (evals, grading) | `groq:openai/gpt-oss-120b` | none by default (`LLM_JUDGE_FALLBACKS`) |
| `embedding` | `mistral:mistral-embed` | never (vectors from two models are not comparable) |
| `rerank` | `google:gemini-3.5-flash-lite` | none by default; `LLM_RERANK=none` disables it |
| `stt` (speech-to-text) | `groq:whisper-large-v3` | never |

¹ Groq is only tried when the prompt fits `GROQ_MAX_PROMPT_TOKENS`. A provider without a key is
removed from fallback chains at startup, with a warning.

### Free-tier limits behind these choices

Collected in **November 2026**; these offers change often, re-check them in each console.

| Provider | Limit | Source | Consequence |
|---|---|---|---|
| Google `gemini-3.8-flash` | 5 req/min, **20 req/day** | measured (429) | reserved for vision |
| Google `gemini-3.5-flash-lite` | ~10 req/min, ~1,500 req/day | announced | `agent` and `rerank` roles (quota counted per model) |
| Groq `gpt-oss-120b` | 30 req/min, 1,000 req/day, **8,000 tokens/min** | documented | short prompts only: routing, judge |
| Groq `whisper-large-v3` | 20 req/min, 2,000 req/day | documented | transcription |
| Mistral (free plan, no pay-as-you-go) | no access to `mistral-large`; `ministral-8b` 2 req/min; `mistral-embed` 60 req/min | measured | embeddings and fallback only |
| OpenRouter (`:free` models) | 20 req/min, 50 req/day | documented | last resort |

To save these quotas: client-side rate limiter (wait rather than get a 429), retry with backoff
then fallback, remaining quota read from response headers (Groq, Mistral) or counted locally in
Redis (Google, OpenRouter), and replay mode for tests and demos. Original decision: ADR 0001,
replaced by the constitution (available in the git history).

### Measurements

One run of `pnpm llm:check` (`free` profile, 24 November 2026, one call per role: this is not a
benchmark):

| Role | Model | Latency | Remaining quota shown | Quota source |
|---|---|---|---|---|
| router | groq:openai/gpt-oss-120b | 243 ms | 999/1000 req/day, 7669/8000 tokens/min | headers |
| agent | google:gemini-3.5-flash-lite | 524 ms | 1497/1500 req/day | local counter (Redis) |
| vision | google:gemini-3.8-flash | failed | 429: 20 req/day quota reached | local counter (Redis) |
| judge | groq:openai/gpt-oss-120b | 408 ms | 998/1000 req/day | headers |
| embedding | mistral:mistral-embed | 436 ms | 59/60 req/min | headers |
| rerank | google:gemini-3.5-flash-lite | 766 ms | 1496/1500 req/day | local counter (Redis) |
| stt | groq:whisper-large-v3 | 261 ms | 1999/2000 req/day | headers |

The `vision` failure shows the 20-requests-per-day limit of `gemini-3.8-flash`. Money spent so
far: €0. The quality / latency / cost benchmark per provider (`pnpm evals:bench`) and the
avoided-cost calculation are **planned** (phase 13).

## Quick start

### Prerequisites

- Node 24 (`.nvmrc` file);
- pnpm 12 (`packageManager` field, enabled by `corepack enable`);
- Docker (Docker Desktop running).

### Run the project

```bash
corepack enable
pnpm i
cp .env.example .env     # then fill in the variables below
docker compose up -d     # Postgres, Qdrant, Redis, Mailpit
pnpm db:migrate && pnpm db:seed
pnpm dev                 # API (port 4000) + web (port 3000)
```

Variables to fill in `.env`:

| Variable | Required for | Value |
|---|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | starting the API | two different values of at least 32 characters: `openssl rand -base64 48` |
| `DATABASE_URL` | API, migrations, seed | the default works with Docker Compose |
| `GOOGLE_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY` | `pnpm llm:check` (`free` profile) | free keys: [Google AI Studio](https://aistudio.google.com/apikey), [Groq](https://console.groq.com/keys), [Mistral](https://console.mistral.ai/) (never enable pay-as-you-go) |
| `OPENROUTER_API_KEY` | optional | last fallback of the `agent` chain |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | optional | without keys, tracing is disabled without error |
| `DEMO_PASSWORD` | seed | password of the demo accounts (default `hotelia-demo`) |

Signing in to the web app needs no LLM key.

**A native Postgres already uses port 5432?** Set `HOTELIA_PG_PORT=5433` in `.env` and use the
same port in `DATABASE_URL` and `ANALYTICS_DATABASE_URL`, before `docker compose up -d`.

### Fictional data (`packages/fixtures`)

`pnpm fixtures:generate` recreates all the data deterministically: same `seed` and
`anchorDate`, same files (`--seed`, `--anchor` and `--out` are optional). Everything is
fictional; names of real brands are filtered out by a guard.

- `packages/fixtures/generated/`: data files at the root (`hotels.json`, `bookings.json`,
  `reviews.json`, `breakfast.json`...), plus `documents/` (15 PDFs), `delivery-notes/`,
  `photos/` and `audio/`.
- `packages/fixtures/generated/eval/`: the eval ground truth (expected answers, review traps,
  trapped PDF for the attacks). **No agent or server may read it**: an ESLint rule allows only
  `@hotelia/fixtures/catalog` in agents and servers.
- Third-party files (Pexels photos, macOS voices, DejaVu font):
  [`packages/fixtures/LICENSES.md`](packages/fixtures/LICENSES.md).

### Open the app

- Web: <http://localhost:3000>
- Accounts: `lea@hotelia.example` and `nadia@hotelia.example` (staff), `marc@hotelia.example` (gm),
  `sophie@hotelia.example` (owner), `admin@hotelia.example` (admin); password =
  `DEMO_PASSWORD` (default `hotelia-demo`)
- API docs: <http://localhost:4000/docs> (JSON: `/docs/openapi.json`, disabled by default in
  production)
- Mailpit: <http://localhost:8025>

To run the apps separately: `pnpm --filter @hotelia/api dev` and
`pnpm --filter @hotelia/web dev`.

### Other commands

| Command | Purpose |
|---|---|
| `pnpm llm:check` | calls every role of the current profile (~7 real calls): resolved model, key, capabilities, latency, remaining quota and its source, fallback chains |
| `pnpm test` | unit and integration tests (Vitest, `fake` provider, no network call); integration tests use Postgres (`*_test` databases created and dropped on each run) and, when it is running, Redis; without them they are skipped locally |
| `pnpm --filter @hotelia/llm test:contract` | contract test against the real providers (local only; a provider without a key is skipped) |
| `pnpm e2e` | Playwright tests of the web app, **local only**: Postgres up, migrated and seeded; the API and web app are started if not already running (first run: `pnpm --filter @hotelia/web exec playwright install chromium`) |
| `pnpm lint && pnpm typecheck` | ESLint (including the architecture rules) and strict TypeScript |
| `pnpm api:generate` | regenerates OpenAPI and `packages/api-client` after an API change |
| `pnpm db:generate` / `pnpm db:studio` | new migration after changing `packages/db/src/schema.ts` / browse the database |
| `pnpm fixtures:generate` | regenerates the fictional data in `packages/fixtures/generated/` (options `--seed`, `--anchor`, `--out`) |
| `pnpm fixtures:audio` | regenerates the 6 voice recordings with macOS speech synthesis (macOS only; the files are already committed) |

## Switching LLM provider

Code asks for a model by **role** (`getChatModel("agent")`, `getEmbeddings()`…) and knows no
provider. Switching provider happens in `.env` or on the command line:

```bash
LLM_PROFILE=free pnpm llm:check                        # default, free
LLM_AGENT=groq:openai/gpt-oss-120b pnpm llm:check      # one role, provider:model format
LLM_AGENT_FALLBACKS=google:gemini-3.8-flash,mistral:ministral-8b-latest pnpm llm:check
LLM_PROFILE=mixed pnpm llm:check                       # Claude on Bedrock for agent and vision (AWS credits)
```

- `LLM_PROFILE`: `free` (default) · `local` (native Ollama, offline) · `mixed` · `bedrock`.
- `LLM_<ROLE>`: `LLM_ROUTER`, `LLM_AGENT`, `LLM_VISION`, `LLM_JUDGE`, `LLM_EMBEDDING`,
  `LLM_RERANK`, `LLM_STT`.
- `LLM_RECORD_MODE`: `off` · `record` (stores real responses on disk) · `replay` (replays them
  without network).
- The `local` profile is not usable end to end yet: local `rerank` and `stt` are planned but
  not implemented (clear error; use `LLM_RERANK=none` and `LLM_STT=groq:whisper-large-v3`).

Adding a provider = one file in `packages/llm/src/providers/` and one registry entry. Why and
how: original rule, replaced by "Bedrock as the only provider" in the constitution.

## Security choices

- **Refresh token rotation with reuse detection**: each refresh consumes the token and issues a
  new one. A used token presented again revokes the whole session (a sign of theft), unless it
  comes back from the same client within 10 seconds (two tabs): that request is refused without
  revoking the session.
- **Tokens stored as HMAC-SHA256** (keyed with `JWT_REFRESH_SECRET`): a database leak alone
  yields no usable token. Passwords hashed with argon2.
- **Same-origin httpOnly cookie**: on the web, the refresh token lives in an `httpOnly`,
  `SameSite=Lax` cookie, `Secure` in production, scoped to `/api/auth`, served through the
  Next.js `/api/*` rewrite. No CORS. The mobile app will receive its tokens in the response body
  (`client: "mobile"`) for `expo-secure-store`.
- **JSON-only bodies** (100 KB max): no form parser, so an HTML form on another site cannot post
  a login (login CSRF).
- **`X-Forwarded-For` ignored by default** (`API_TRUST_PROXY=none`): the Next.js rewrite forwards
  the browser-supplied header unchanged, so trusting it would let a browser forge its IP and
  bypass the rate limiter. Online, the value will be the exact number of trusted proxies; any
  other value (including `loopback`) is rejected at startup.
- **Rate limits** on `/auth/*`, per minute: 5 sign-ins per account and IP, 30 sign-ins per IP,
  30 refreshes or sign-outs per IP.
- **RBAC**: global guard (every route is protected unless `@Public()`), then a role guard; `/me`
  reads the role and hotel from the database rather than from the token.
- **No secrets in client apps**: no LLM key in the web app (an ESLint rule forbids
  `@hotelia/llm` on the client side); `NEXT_PUBLIC_*` variables are public. One `.env` at the
  root, never committed.
- **Web HTTP headers**: `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`. A full script CSP comes with deployment (phase 15).
- **Supply chain**: pnpm refuses versions published less than 24 hours ago
  (`minimumReleaseAge: 1440`), install scripts denied by default (`allowBuilds`), GitHub Actions
  pinned to a commit SHA, Docker ports bound to `127.0.0.1`.

AI guardrails (prompt-injection detection, PII masking, attack demo) are **planned** for
phase 13.

## Testing and CI

| Where | What | API keys |
|---|---|---|
| CI (GitHub Actions, on every PR and on `main`) | format, lint, typecheck, `pnpm test` (with a Postgres service), API contract up to date (`pnpm api:generate` then `git diff --exit-code`), web build | none: `fake` provider, `LLM_RECORD_MODE=replay` |
| Local | all of the above + `pnpm e2e` (Playwright) | none |
| Local, on demand | `pnpm llm:check`, `pnpm --filter @hotelia/llm test:contract` | keys of the chosen profile |

API tests cover sign-in, refresh token rotation and reuse, per-role RBAC, the rate limiter,
configuration and the OpenAPI document. `packages/llm` tests cover configuration, fallback after
a 429, the rate limiter, replay and the shared provider contract (with `fake`).

## Documentation

| Document | Content |
|---|---|
| [`DEMARRAGE.md`](DEMARRAGE.md) | step-by-step setup guide (French): tools, free keys, `.env` |
| [`docs/FONCTIONNALITES.md`](docs/FONCTIONNALITES.md) | features from the users' point of view |
| [`docs/SPEC.md`](docs/SPEC.md) | product and technical specification |
| [`.specify/memory/constitution.md`](.specify/memory/constitution.md) | constitution: principles, constraints, method, cross-cutting decisions |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | order of the specs to write (Spec Kit) |
| [`docs/COUTS.md`](docs/COUTS.md) | AWS credits and costs, what stays free |
| `specs/` | one Spec Kit spec per feature (spec, plan, research, contracts, tasks) |

Planning documents in `docs/` are written in French.

## License

All rights reserved. Personal showcase project, no open-source license at this time. Not
affiliated with Accor or any hotel group; all data is fictional.
