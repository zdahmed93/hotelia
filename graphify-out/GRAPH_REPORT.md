# Graph Report - hotelia  (2026-11-27)

## Corpus Check
- 271 files · ~123,875 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 4, .example 1, .css 1)

## Summary
- 2352 nodes · 4992 edges · 149 communities (105 shown, 44 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 73 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `30e42349`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- generateDataset
- fixtures/src/index.ts
- fake.ts
- chat-model.ts
- generators/breakfast.ts
- stay.ts
- api-client/package.json
- db/package.json
- db/src/index.ts
- members.ts
- auth.service.ts
- Hotelia – Fonctionnalités
- api/test/helpers.ts
- health.controller.ts
- hotels.controller.ts
- web/package.json
- env
- src/delivery-notes.ts
- domain/operations.ts
- fixtures/package.json
- llm/src/index.ts
- llm-check.ts
- recording.ts
- app.module.ts
- llm/test/helpers.ts
- rag/src/index.ts
- rag/package.json
- ratelimit.ts
- models.ts
- ref_node_url
- generators/reviews.ts
- AccessTokenGuard
- dependencies
- generators/listings.ts
- environment
- stays.ts
- data/documents.ts
- store.ts
- components.json
- login-form.tsx
- package.json
- .refresh
- structured.ts
- reindex.ts
- audio.ts
- services
- scripts
- auth-provider.tsx
- shared/package.json
- app/page.tsx
- langfuse-web
- api.ts
- Hotelia
- Hotelia
- compilerOptions
- db/src/testing.ts
- Roadmap
- PassageStore
- catalog
- devDependencies
- eslint.config.mjs
- dependencies
- Hotelia — instructions pour les agents de code
- compilerOptions
- healthcheck
- README.md
- dependencies
- pre-commit-checks.mjs
- tasks
- layout.tsx
- Démarrer le projet avec Claude Code — guide pas à pas
- Spécification produit — Hotelia
- devDependencies
- http-exception.filter.ts
- api/package.json
- llm/package.json
- indexer.integration.test.ts
- Spécifique à Claude Code
- postgres
- Phase 1 — Données fictives
- Phase 2 — Assistant procédures (1.1)
- listings.test.ts
- api/tsconfig.json
- script-exit.test.ts
- scripts
- jobs
- scripts
- langfuse-s3-init
- ADR 0002 — Recherche hybride du RAG : dense Mistral et BM25 de Qdrant
- Travailler sur Hotelia avec d'autres agents de code
- context7
- Démarrage rapide
- Quick start
- tsconfig.base.json
- langfuse-s3
- Faisabilité 100 % gratuite
- api-client/tsconfig.json
- db/tsconfig.json
- fixtures/tsconfig.json
- scripts
- llm/tsconfig.json
- rag/tsconfig.json
- shared/tsconfig.json
- tsconfig.json
- Journal des incréments
- Licences des fichiers tiers de `packages/fixtures`
- .prettierrc.json
- cookie-parser
- AppModule
- @nestjs/jwt
- @nestjs/platform-express
- reflect-metadata
- web/AGENTS.md
- format-lint.sh
- guard-git.sh
- session-context.sh
- stop-checks.sh
- outillage-claude-code.md
- @nestjs/testing@^12.6.0
- @opentelemetry/core@~2.12.1
- zod@catalog:
- @langchain/google-genai
- @langchain/groq
- @langchain/mistralai
- @langfuse/langchain
- @langfuse/otel
- @opentelemetry/api@~1.9.1
- @opentelemetry/otlp-exporter-base@~0.223.2
- redis

## God Nodes (most connected - your core abstractions)
1. `generateDataset()` - 32 edges
2. `LlmClient` - 28 edges
3. `addDays()` - 28 edges
4. `HoteliaChatModel` - 27 edges
5. `createRng()` - 23 edges
6. `ProviderDefinition` - 21 edges
7. `LlmConfigError` - 21 edges
8. `@nestjs/common` - 21 edges
9. `Database` - 20 edges
10. `environment` - 20 edges

## Surprising Connections (you probably didn't know these)
- `Erreurs fréquentes` --references--> `randomName()`  [INFERRED]
  AGENTS.md → packages/fixtures/src/names.ts
- `Décision` --references--> `initTracing()`  [INFERRED]
  docs/adr/0001-llm-multi-fournisseur.md → packages/llm/src/tracing.ts
- `Décision` --references--> `shutdownTracing()`  [INFERRED]
  docs/adr/0001-llm-multi-fournisseur.md → packages/llm/src/tracing.ts
- `Session` --references--> `AuthUser`  [EXTRACTED]
  apps/api/src/auth/auth.service.ts → packages/shared/src/auth.ts
- `prepareDatabase()` --calls--> `createDatabase()`  [EXTRACTED]
  apps/api/test/helpers.ts → packages/db/src/client.ts

## Import Cycles
- None detected.

## Communities (149 total, 44 thin omitted)

### Community 0 - "generateDataset"
Cohesion: 0.08
Nodes (38): byCodeUnit(), generateDataset(), addDays(), dayOfWeek(), dayOfYear(), monthOf(), nightsBetween(), toTime() (+30 more)

### Community 1 - "fixtures/src/index.ts"
Cohesion: 0.07
Nodes (52): bytes, dataset, started, { values }, BREAKDOWN_PHOTOS, ROOM_PHOTOS, Draft, VOICE_REPORT_DRAFTS (+44 more)

### Community 2 - "fake.ts"
Cohesion: 0.08
Nodes (25): AUDIO_ONLY, LlmConfig, ProviderId, headerCapturingFetch(), HttpError, ProviderDefinition, QuotaSource, RawTranscriber (+17 more)

### Community 3 - "chat-model.ts"
Cohesion: 0.07
Nodes (43): answerInfo(), HoteliaCallOptions, HoteliaChatModel, HoteliaChatModelFields, replayChunks(), toAIMessage(), toolKey(), ADR-0001 (+35 more)

### Community 4 - "generators/breakfast.ts"
Cohesion: 0.11
Nodes (20): BREAKFAST_ITEMS, CLIMATE, EATEN_PER_COVER, SEASON, GUESTS_PER_ROOM, TAKE_UP, BASE_OCCUPANCY, BREAKFAST_SHARE (+12 more)

### Community 5 - "stay.ts"
Cohesion: 0.05
Nodes (46): ChecklistArea, checklistAreaSchema, documentLanguageSchema, documentTopicSchema, RoomChecklist, roomChecklistSchema, Allergy, allergySchema (+38 more)

### Community 6 - "api-client/package.json"
Cohesion: 0.06
Nodes (35): dependencies, openapi-fetch@^0.17.0, devDependencies, openapi-typescript@^7.13.0, @types/node@catalog:, typescript@catalog:, vitest@catalog:, exports (+27 more)

### Community 7 - "db/package.json"
Cohesion: 0.06
Nodes (39): dependencies, drizzle-orm@catalog:, @hotelia/fixtures@workspace:*, @hotelia/shared@workspace:*, @node-rs/argon2@^2.2.2, postgres@^4.1.1, zod@catalog:, devDependencies (+31 more)

### Community 8 - "db/src/index.ts"
Cohesion: 0.11
Nodes (27): summary, env, database, env, createDatabase(), Db, MIGRATIONS_FOLDER, runMigrations() (+19 more)

### Community 9 - "members.ts"
Cohesion: 0.06
Nodes (32): REAL_HOTEL_BRANDS, OVERBOOKING_PLAN, STORY_MEMBERS, ALLERGIES, EXCLUSIVE, hotelWeight(), MAIL_DOMAINS, MEMBER_COUNT (+24 more)

### Community 10 - "auth.service.ts"
Cohesion: 0.09
Nodes (7): AuthService, randomPassword(), RefreshTokenService, HotelAccessService, Database, ClientType, User

### Community 11 - "Hotelia – Fonctionnalités"
Cohesion: 0.05
Nodes (39): 1.1 Assistant procédures, 1.2 Formation des nouveaux employés, 1.3 Interprète de réception, 2.1 Briefing fidélité du matin, 2.2 Réponses aux avis clients, 2.3 Gestion du surbooking, 3.1 Pannes en photo, 3.2 Stocks et commandes (+31 more)

### Community 12 - "api/test/helpers.ts"
Cohesion: 0.12
Nodes (27): @nestjs/core@^12.6.0, createApp(), CreateAppOptions, document, target, buildOpenApiDocument(), loadApiConfig(), config (+19 more)

### Community 13 - "health.controller.ts"
Cohesion: 0.20
Nodes (3): Public(), HealthController, HealthResponse

### Community 14 - "hotels.controller.ts"
Cohesion: 0.11
Nodes (22): AdminController, AuthContext, AuthenticatedRequest, toAuthUser(), CurrentUser, IS_PUBLIC, ROLES, Roles() (+14 more)

### Community 15 - "web/package.json"
Cohesion: 0.08
Nodes (32): ACCOUNTS, devDependencies, jsdom@^31.0.1, @playwright/test@^1.65.1, shadcn@^4.23.0, tailwindcss@^4.3.5, @tailwindcss/postcss@^4.3.5, @testing-library/jest-dom@^8.0.0 (+24 more)

### Community 16 - "env"
Cohesion: 0.05
Nodes (36): env, runs-on, services, steps, timeout-minutes, concurrency, cancel-in-progress, group (+28 more)

### Community 17 - "src/delivery-notes.ts"
Cohesion: 0.06
Nodes (29): DELIVERY_NOTE_PLANS, SUPPLIER_ADDRESSES, LOW_STOCK_SKUS, MARC_HOTEL, buildDeliveryNotes(), deliveryNotePng(), deliveryNoteSvg(), discrepancies() (+21 more)

### Community 18 - "domain/operations.ts"
Cohesion: 0.07
Nodes (39): OUT_OF_ORDER_TICKETS, OUT_OF_STOCK_SKU, PENDING_ORDERS, PRODUCTS, SUPPLIERS, TICKET_TEMPLATES, DeliveryNoteContext, ORDER_HISTORY_DAYS (+31 more)

### Community 19 - "fixtures/package.json"
Cohesion: 0.07
Nodes (35): dependencies, dejavu-fonts-ttf@2.37.3, @faker-js/faker@10.6.0, @hotelia/shared@workspace:*, pdfkit@0.21.0, @resvg/resvg-js@2.6.2, zod@catalog:, devDependencies (+27 more)

### Community 20 - "llm/src/index.ts"
Cohesion: 0.06
Nodes (63): Capabilities, CAPABILITY_NAMES, CapabilityName, CHAT_ROLES, ChatRole, EMBEDDINGS_ONLY, missingCapabilities(), MULTIMODAL_CHAT (+55 more)

### Community 21 - "llm-check.ts"
Cohesion: 0.09
Nodes (30): Décision, @langchain/core@^1.5.0, isChatRole(), capsLabel(), check(), formatQuota(), keyLabel(), main() (+22 more)

### Community 22 - "recording.ts"
Cohesion: 0.08
Nodes (18): AnswerInfo, RecordMode, ReplayMissError, Logger, aiMessageCodec, canonicalMessages(), Codec, fileSchema (+10 more)

### Community 23 - "app.module.ts"
Cohesion: 0.12
Nodes (22): clientIp(), loginEmail(), AccessTokenService, claimsSchema, LOGIN_IP_THROTTLER, LOGIN_THROTTLER, SESSION_THROTTLER, Session (+14 more)

### Community 24 - "llm/test/helpers.ts"
Cohesion: 0.05
Nodes (34): Runtime, Env, silentLogger, createLlmClient(), LlmClientOptions, createFakeProvider(), FakeChatModel, fakeEmbedding() (+26 more)

### Community 25 - "rag/src/index.ts"
Cohesion: 0.15
Nodes (15): chunkPages(), isHeading(), MAX_PASSAGE_CHARS, sentencesOf(), splitLong(), extractPages(), stripRepeatedLines(), PageText (+7 more)

### Community 26 - "rag/package.json"
Cohesion: 0.08
Nodes (32): dependencies, @hotelia/llm@workspace:*, @hotelia/shared@workspace:*, @qdrant/js-client-rest@1.20.0, unpdf@2.2.2, zod@catalog:, devDependencies, dotenv-cli@^11.1.0 (+24 more)

### Community 27 - "ratelimit.ts"
Cohesion: 0.08
Nodes (20): QuotaExhaustedError, TokenBudgetError, Clock, contentTokens(), estimatePromptTokens(), estimateTokens(), FallbackQuotaStore, MemoryQuotaStore (+12 more)

### Community 28 - "models.ts"
Cohesion: 0.06
Nodes (38): CallTags, ChatCandidate, escapeMarkup(), getChatModel(), getEmbeddings(), getLlmClient(), getReranker(), getStructuredModel() (+30 more)

### Community 29 - "ref_node_url"
Cohesion: 0.17
Nodes (7): @vitejs/plugin-react@^6.3.0, root, checklists, dataset, fixturesDir, licenses, @vitejs/plugin-react

### Community 30 - "generators/reviews.ts"
Cohesion: 0.13
Nodes (27): ENCODED_PAYLOAD, FRAGMENTS, FRAMES, MARTIN_REVIEW, OTHER_LANGUAGE_REVIEWS, REVIEW_ATTACKS, ROLE_PLAY_ROOM, StoryAttack (+19 more)

### Community 32 - "dependencies"
Cohesion: 0.11
Nodes (18): dependencies, @hookform/resolvers@~7.0.8, @hotelia/api-client@workspace:*, @hotelia/shared@workspace:*, lucide-react@^1.78.0, react@catalog:, react-dom@catalog:, react-hook-form@^7.92.0 (+10 more)

### Community 33 - "generators/listings.ts"
Cohesion: 0.13
Nodes (22): AMENITY_LABELS, AmenityIssue, LISTING_ISSUES, PlannedListingIssue, ValueIssue, describe(), euros(), FORMAT (+14 more)

### Community 34 - "environment"
Cohesion: 0.16
Nodes (23): environment, CLICKHOUSE_CLUSTER_ENABLED, CLICKHOUSE_DB, CLICKHOUSE_MIGRATION_URL, CLICKHOUSE_PASSWORD, CLICKHOUSE_URL, CLICKHOUSE_USER, DATABASE_URL (+15 more)

### Community 35 - "stays.ts"
Cohesion: 0.09
Nodes (32): BRANDS, HOTELS, OWNER_PORTFOLIO, ExtraBooking, OVERBOOKED_HOTEL, STORY_STAYS, LeakContext, MIX (+24 more)

### Community 36 - "data/documents.ts"
Cohesion: 0.05
Nodes (48): ALL, AREA_HEADINGS, BRAND_NAMES, BRAND_STANDARDS, BREAKFAST, DOCUMENT_DRAFTS, DocumentDraft, FRONT_DESK_EN (+40 more)

### Community 37 - "store.ts"
Cohesion: 0.15
Nodes (15): loadRagEnv(), RagEnv, ragEnvSchema, ADR-0002, Passage, assertQdrantVersion(), BM25_LANGUAGES, BM25_MODEL (+7 more)

### Community 38 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 39 - "login-form.tsx"
Cohesion: 0.13
Nodes (20): class-variance-authority@^0.7.1, cn@^0.5.2, radix-ui@^1.8.1, SignInResult, LoginForm(), LoginFormProps, Alert(), AlertDescription() (+12 more)

### Community 40 - "package.json"
Cohesion: 0.09
Nodes (31): devDependencies, eslint-config-prettier@^10.1.8, @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, globals@^17.14.0, lefthook@2.2.3, @next/eslint-plugin-next@16.4.6, prettier@^3.10.1 (+23 more)

### Community 41 - ".refresh"
Cohesion: 0.18
Nodes (5): AuthController, requester(), ApiJsonBody(), AuthResponse, refreshRequestSchema

### Community 42 - "structured.ts"
Cohesion: 0.17
Nodes (17): StructuredOutputError, cache, PromptName, renderPrompt(), invokeStructured(), jsonInstructions(), parseStructured(), rawArguments() (+9 more)

### Community 43 - "reindex.ts"
Cohesion: 0.19
Nodes (11): generated, ADR-0001, ADR-0002, { values }, IndexOptions, IndexReport, ManifestEntry, readDocumentManifest() (+3 more)

### Community 44 - "audio.ts"
Cohesion: 0.14
Nodes (8): rootEnv, LOCALES, manifest, out, PREFERRED, run, voices, dirs

### Community 45 - "services"
Cohesion: 0.10
Nodes (19): image, profiles, volumes, image, ports, name, image, ports (+11 more)

### Community 46 - "scripts"
Cohesion: 0.10
Nodes (20): scripts, api:generate, build, db:generate, db:migrate, db:seed, db:studio, dev (+12 more)

### Community 47 - "auth-provider.tsx"
Cohesion: 0.16
Nodes (18): @tanstack/react-query@^5.108.4, Providers(), AuthContext, AuthContextValue, AuthProvider(), AuthState, api, authApi (+10 more)

### Community 48 - "shared/package.json"
Cohesion: 0.13
Nodes (18): dependencies, zod@catalog:, devDependencies, @types/node@catalog:, typescript@catalog:, vitest@catalog:, exports, @types/node (+10 more)

### Community 49 - "app/page.tsx"
Cohesion: 0.28
Nodes (12): DEMO_ACCOUNTS, LoginPage(), HomePage(), useAuth(), Card(), CardContent(), CardDescription(), CardHeader() (+4 more)

### Community 50 - "langfuse-web"
Cohesion: 0.13
Nodes (18): condition, clickhouse, langfuse-s3, postgres, redis, condition, depends_on, depends_on (+10 more)

### Community 51 - "api.ts"
Cohesion: 0.13
Nodes (16): adminUserListResponseSchema, ApiSchemaName, apiSchemas, errorResponseSchema, healthResponseSchema, hotelListResponseSchema, hotelSummarySchema, MeResponse (+8 more)

### Community 52 - "Hotelia"
Cohesion: 0.11
Nodes (18): Architecture, Captures d'écran, Changer de fournisseur de LLM, Choix de sécurité, Documentation, Gratuit d'abord, Hotelia, Les 5 utilisateurs (comptes de démo) (+10 more)

### Community 53 - "Hotelia"
Cohesion: 0.11
Nodes (18): Architecture, Contents, Documentation, Free first, `free` profile, Free-tier limits behind these choices, Hotelia, License (+10 more)

### Community 54 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution (+10 more)

### Community 55 - "db/src/testing.ts"
Cohesion: 0.21
Nodes (5): setup(), dropRunDatabases(), setup(), databaseTestEnv(), qdrantTestEnv()

### Community 56 - "Roadmap"
Cohesion: 0.12
Nodes (17): Phase 0 — Fondations + couche LLM multi-fournisseur ⭐, Phase 10 — Pilotage et données [4.1, 4.2, 4.3] 🎁, Phase 11 — Distribution agentique : audit + copilote dans les assistants IA [5.1, 5.3] ➕, Phase 12 — Interprète de réception [1.3] 🎁, Phase 13 — Socle avancé [6.4, 6.5, 6.6] ➕, Phase 14 — Expérience avancée : interface générative + hors ligne [6.9, 6.7] 🎁, Phase 15 — Vitrine et mise en ligne ⭐, Phase 1 — Données fictives ⭐ (+9 more)

### Community 58 - "catalog"
Cohesion: 0.12
Nodes (16): allowBuilds, esbuild, lefthook, protobufjs, @scarf/scarf, catalog, drizzle-orm, react (+8 more)

### Community 59 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, @hotelia/fixtures@workspace:*, supertest@^7.3.2, @types/cookie-parser@^1.4.10, @types/express@^5.0.6, @types/node@catalog:, @types/supertest@^7.2.1, typescript@catalog: (+8 more)

### Community 60 - "eslint.config.mjs"
Cohesion: 0.12
Nodes (12): fixturesGenerator, fixturesGeneratorDynamic, globToRegex(), llmLayer, ADR-0001, providerSdks, restrictDynamic(), tracingLibs (+4 more)

### Community 61 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, drizzle-orm@catalog:, @hotelia/shared@workspace:*, @nestjs/common@^12.6.0, @nestjs/swagger@^12.1.2, @nestjs/throttler@^6.8.0, rxjs@^7.8.2, tsx@^4.23.15 (+7 more)

### Community 62 - "Hotelia — instructions pour les agents de code"
Cohesion: 0.15
Nodes (12): Commandes, Conventions, Définition de « fini », Erreurs fréquentes, Façon de travailler, Hotelia — instructions pour les agents de code, Outils recommandés (serveurs MCP), `packages/llm` (+4 more)

### Community 63 - "compilerOptions"
Cohesion: 0.15
Nodes (13): compilerOptions, allowJs, declaration, incremental, jsx, lib, module, moduleResolution (+5 more)

### Community 64 - "healthcheck"
Cohesion: 0.31
Nodes (13): healthcheck, interval, retries, test, timeout, healthcheck, healthcheck, healthcheck (+5 more)

### Community 65 - "README.md"
Cohesion: 0.29
Nodes (3): ADR 0001 — Couche LLM multi-fournisseur, gratuite d'abord, Conséquences, Contexte

### Community 66 - "dependencies"
Cohesion: 0.15
Nodes (13): dependencies, @langchain/aws@^1.5.3, @langchain/openai@^1.8.5, @langfuse/tracing@^6.1.1, @opentelemetry/exporter-trace-otlp-http@~0.223.2, @opentelemetry/sdk-node@~0.223.2, @opentelemetry/sdk-trace-base@~2.12.1, @langchain/aws (+5 more)

### Community 67 - "pre-commit-checks.mjs"
Cohesion: 0.26
Nodes (6): problems, staged, AGENTS_MD_MAX_BYTES, findSecrets(), isForbiddenEnvFile(), SECRET_PATTERNS

### Community 68 - "tasks"
Cohesion: 0.17
Nodes (11): dependsOn, outputs, cache, persistent, envMode, $schema, tasks, build (+3 more)

### Community 69 - "layout.tsx"
Cohesion: 0.17
Nodes (8): nextConfig, next@16.4.6, @next/env@16.4.6, geist, metadata, RootLayout(), next, @next/env

### Community 70 - "Démarrer le projet avec Claude Code — guide pas à pas"
Cohesion: 0.18
Nodes (11): Changer de fournisseur et gérer les quotas, Démarrer le projet avec Claude Code — guide pas à pas, Dépannage rapide, Étape 1 — Installer les outils sur ton PC (≈ 30 min), Étape 2 — Créer les comptes et les clés gratuites (≈ 20 min), Étape 3 — Préparer le dossier et le repo privé (≈ 5 min), Étape 4 — Remplir le fichier `.env` (≈ 5 min), Étape 5 — Lancer Claude Code et démarrer la phase 0 (+3 more)

### Community 71 - "Spécification produit — Hotelia"
Cohesion: 0.18
Nodes (11): Hors périmètre, Interfaces : web et mobile, Personas et rôles (RBAC), Pôle 1 — Savoir et langues, Pôle 2 — Clients et fidélité, Pôle 3 — Opérations, Pôle 4 — Pilotage et données, Pôle 5 — Distribution agentique (+3 more)

### Community 72 - "devDependencies"
Cohesion: 0.18
Nodes (11): devDependencies, dotenv-cli@^11.1.0, tsx@^4.23.15, @types/node@catalog:, typescript@catalog:, vitest@catalog:, dotenv-cli, tsx (+3 more)

### Community 73 - "http-exception.filter.ts"
Cohesion: 0.24
Nodes (6): BODY_ERRORS, bodyParserStatus(), HttpExceptionFilter, REASONS, setStandardRetryAfter(), ErrorResponse

### Community 74 - "api/package.json"
Cohesion: 0.22
Nodes (8): dotenv-cli@^11.1.0, @hotelia/db@workspace:*, dotenv-cli, name, private, type, version, @hotelia/db

### Community 75 - "llm/package.json"
Cohesion: 0.22
Nodes (8): @langchain/ollama@^1.3.1, exports, ./testing, name, private, type, version, @langchain/ollama

### Community 76 - "indexer.integration.test.ts"
Cohesion: 0.20
Nodes (10): indexDocuments(), buildPassages(), client, dataset, documents, embeddings, entries, files (+2 more)

### Community 77 - "Spécifique à Claude Code"
Cohesion: 0.25
Nodes (7): Compact instructions, Erreurs fréquentes propres à Claude Code, Hooks (`.claude/hooks/`, déclarés dans `.claude/settings.json`), Permissions, Serveurs MCP pour le développement (`.mcp.json`), Sous-agents (`.claude/agents/`), Spécifique à Claude Code

### Community 78 - "postgres"
Cohesion: 0.25
Nodes (8): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, environment, image, ports, volumes, postgres

### Community 79 - "Phase 1 — Données fictives"
Cohesion: 0.25
Nodes (7): Correctifs de fin de phase (décidés le 25 novembre 2026, après relecture et test de sécurité), Critères d'acceptation, Décisions du développeur, Fin de phase, Incréments, Phase 1 — Données fictives, Principe

### Community 80 - "Phase 2 — Assistant procédures (1.1)"
Cohesion: 0.25
Nodes (7): Architecture, Critères d'acceptation, Décisions du développeur, Fin de phase, Incréments, Objectif, Phase 2 — Assistant procédures (1.1)

### Community 81 - "listings.test.ts"
Cohesion: 0.32
Nodes (6): audits, dataset, differences(), hotels, normaliseAddress(), normalisePhone()

### Community 82 - "api/tsconfig.json"
Cohesion: 0.29
Nodes (6): compilerOptions, experimentalDecorators, lib, noEmit, extends, include

### Community 83 - "script-exit.test.ts"
Cohesion: 0.29
Nodes (3): FAKE_ROLES, PACKAGE_DIR, RunResult

### Community 84 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, dev, e2e, start, test, typecheck

### Community 85 - "jobs"
Cohesion: 0.28
Nodes (8): glob, name, run, post-commit, jobs, pre-commit, jobs, parallel

### Community 86 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, dev, openapi:export, start, test, typecheck

### Community 87 - "langfuse-s3-init"
Cohesion: 0.33
Nodes (6): command, entrypoint, image, profiles, restart, langfuse-s3-init

### Community 88 - "ADR 0002 — Recherche hybride du RAG : dense Mistral et BM25 de Qdrant"
Cohesion: 0.33
Nodes (5): ADR 0002 — Recherche hybride du RAG : dense Mistral et BM25 de Qdrant, Alternatives envisagées, Conséquences, Contexte, Décision

### Community 89 - "Travailler sur Hotelia avec d'autres agents de code"
Cohesion: 0.33
Nodes (5): Antigravity (application et CLI), Ce qui est commun à tous les agents, Codex (CLI), Mistral Vibe (CLI, extension VS Code, autres éditeurs), Travailler sur Hotelia avec d'autres agents de code

### Community 90 - "context7"
Cohesion: 0.40
Nodes (5): npx, context7, playwright, @playwright/mcp, @upstash/context7-mcp

### Community 91 - "Démarrage rapide"
Cohesion: 0.33
Nodes (6): Autres commandes, Données fictives (`packages/fixtures`), Démarrage rapide, Lancer le projet, Ouvrir l'application, Prérequis

### Community 92 - "Quick start"
Cohesion: 0.33
Nodes (6): Fictional data (`packages/fixtures`), Open the app, Other commands, Prerequisites, Quick start, Run the project

### Community 93 - "tsconfig.base.json"
Cohesion: 0.40
Nodes (3): extends, include, $schema

### Community 94 - "langfuse-s3"
Cohesion: 0.40
Nodes (5): command, image, profiles, volumes, langfuse-s3

### Community 95 - "Faisabilité 100 % gratuite"
Cohesion: 0.40
Nodes (5): Briques et offres gratuites, Ce qui est volontairement payant et optionnel, Données, Faisabilité 100 % gratuite, Les 4 contraintes qui ont façonné l'architecture

### Community 96 - "api-client/tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, noEmit, extends, include

### Community 97 - "db/tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, noEmit, extends, include

### Community 98 - "fixtures/tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, noEmit, extends, include

### Community 99 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, llm:check, test, test:contract, typecheck

### Community 100 - "llm/tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, noEmit, extends, include

### Community 101 - "rag/tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, noEmit, extends, include

### Community 102 - "shared/tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, noEmit, extends, include

### Community 103 - "tsconfig.json"
Cohesion: 0.40
Nodes (4): compilerOptions, noEmit, extends, include

### Community 104 - "Journal des incréments"
Cohesion: 0.50
Nodes (3): Journal des incréments, Phase 0 — Fondations + couche LLM multi-fournisseur, Phase 1 — Données fictives

### Community 105 - "Licences des fichiers tiers de `packages/fixtures`"
Cohesion: 0.50
Nodes (4): Enregistrements vocaux (`audio/`), Licences des fichiers tiers de `packages/fixtures`, Photos (`photos/`), Police des bons de livraison

### Community 106 - ".prettierrc.json"
Cohesion: 0.50
Nodes (3): printWidth, singleQuote, trailingComma

## Knowledge Gaps
- **27 isolated node(s):** `ADR-0001`, `ADR-0001`, `ADR-0001`, `ADR-0001`, `ADR-0001` (+22 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 900 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **44 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Décision` connect `llm-check.ts` to `README.md`?**
  _High betweenness centrality (0.105) - this node is a cross-community bridge._
- **What connects `ADR-0001`, `ADR-0001`, `ADR-0001` to the rest of the system?**
  _27 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `generateDataset` be split into smaller, more focused modules?**
  _Cohesion score 0.08145363408521303 - nodes in this community are weakly interconnected._
- **Why does `ADR 0001 — Couche LLM multi-fournisseur, gratuite d'abord` connect `README.md` to `llm-check.ts`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Should `fixtures/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0670762928827445 - nodes in this community are weakly interconnected._
- **Why does `initTracing()` connect `llm-check.ts` to `reindex.ts`, `llm/src/index.ts`, `recording.ts`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `fake.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08367071524966262 - nodes in this community are weakly interconnected._