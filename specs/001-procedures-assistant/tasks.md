---
description: "Tâches de la spec 001 : socle de la plateforme et assistant procédures (1.1)"
---

# Tasks: Socle de la plateforme et assistant procédures (1.1)

**Input**: `specs/001-procedures-assistant/` — [plan.md](plan.md), [spec.md](spec.md),
[research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/),
[quickstart.md](quickstart.md)

**Tests**: obligatoires (constitution, principe IX : TDD sur la logique métier, tests de contrat
sur chaque API et chaque événement). Dans chaque phase, les tests sont écrits d'abord et doivent
échouer avant l'implémentation.

**Organisation** : par user story (US1 à US5 de la spec). Travail sur `main` : après chaque tâche
ou groupe de tâches stable, l'agent s'arrête et propose fichiers + message de commit ; le
développeur commite, puis l'agent coche les tâches.

## Format : `[ID] [P?] [Story] Description`
- **[P]** : parallélisable (fichiers différents, aucune dépendance sur une tâche non terminée)
- **[Story]** : US1 à US5 (phases de user story seulement)

## Conventions de chemins
`services/<nom>/` (services NestJS, paquet `@hotelia/<nom>`), `apps/web/`, `packages/<nom>/`.
Dans chaque service : `src/`, `src/db/schema.ts`, `drizzle/` (migrations **générées** par
`pnpm db:generate`, jamais éditées à la main), `test/`.

---

## Phase 1: Setup (infrastructure partagée)

**Purpose**: dépôt prêt à accueillir les services ; rien de métier.

- [ ] T001 Ajouter `services/*` aux workspaces dans `pnpm-workspace.yaml` et aux tâches dans `turbo.json` (dev, test, typecheck) ; ajouter les scripts racine `dev:core`, `keys:generate`, `evals`, `evals:smoke` dans `package.json`
- [ ] T002 [P] Mettre à jour `docker-compose.yml` : ajouter Kafka KRaft un nœud (`apache/kafka`, port 9092, volume) et Jaeger all-in-one (OTLP 4318, UI 16686) ; retirer Redis et le profil `observability` (Langfuse, ClickHouse, SeaweedFS) et leurs volumes
- [ ] T003 [P] Écrire `docker/postgres/init/10-service-schemas.sql` : un schéma et un rôle de connexion par service (`identity`, `knowledge`, `llm_gateway`, `guests`, `operations`, `insights`, `distribution`, `approvals`, `orchestrator`), chaque rôle propriétaire de son seul schéma (research R5)
- [ ] T004 [P] Réécrire `.env.example` : variables par service (`*_DATABASE_URL` avec le rôle du service, ports), `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_JWKS_URL`, `KNOWLEDGE_LINK_SECRET`, `KAFKA_BROKERS`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `AWS_PROFILE=hotelia`, `AWS_REGION=eu-central-1`, `LLM_<ROLE>` et `LLM_<ROLE>_FALLBACKS` (identifiants Bedrock), `LLM_RECORD_MODE` ; retirer Mistral, Groq, Google, OpenRouter, Ollama, Langfuse, Redis
- [ ] T005 [P] Créer `tooling/scripts/generate-jwt-keys.mjs` (paire ES256 en PEM dans `.keys/`, ignoré par git) et ajouter `.keys/` à `.gitignore`
- [ ] T006 [P] Mettre à jour les règles d'architecture d'`eslint.config.js` et leurs tests dans `tooling/eslint/` : SDK AWS et `@langchain/aws` seulement dans `packages/llm/src/providers/` ; `@opentelemetry/sdk-*` seulement dans `packages/service-kit/src/tracing.ts` ; aucun import d'un service par un autre (`services/*` ne s'importent pas entre eux) ; retirer les règles Langfuse
- [ ] T007 [P] Mettre à jour `.github/workflows/ci.yml` : services Kafka et Qdrant en plus de Postgres, script d'init des schémas, `LLM_RECORD_MODE=replay`, aucune variable AWS ; contrôle « contrat d'API à jour » sur l'OpenAPI de la gateway

---

## Phase 2: Foundational (prérequis bloquants)

**Purpose**: socle commun des 10 services (FR-020), événements, schémas partagés.

**⚠️ CRITICAL**: aucune user story ne commence avant la fin de cette phase.

### Tests d'abord
- [ ] T008 [P] Tests unitaires de l'enveloppe et de l'outbox dans `packages/events/test/envelope.test.ts` (validation de `data-model.md` EventEnvelope : id UUID v7, `type`, `version`, `hotelId` nullable, `traceparent`) et du consommateur idempotent dans `packages/events/test/consumer.test.ts`
- [ ] T009 [P] Test d'intégration outbox → Kafka → consommateur dans `packages/events/test/outbox.integration.test.ts` : un événement écrit dans la transaction est publié une fois ; consommé deux fois, un seul effet (`data-model.md` processed_events.event_id)
- [ ] T010 [P] Tests unitaires du socle dans `packages/service-kit/test/` : config Zod (`config.test.ts`), garde JWKS avec jeton valide / expiré / mauvaise clé / mauvais `kid` (`auth.test.ts`), format d'erreur `errorResponseSchema` (`errors.test.ts`), `/health` (`health.test.ts`)
- [ ] T011 [P] Tests des schémas partagés dans `packages/shared/test/claims.test.ts` (`data-model.md` AccessTokenClaims : `role`, `hotelIds`, `brands`) et `packages/shared/test/procedures.test.ts` (`data-model.md` AskProcedureRequest.question, Citation.marker, union `procedureStreamEventSchema`)

### Implémentation
- [ ] T012 Créer `packages/events/` (`src/envelope.ts`, `src/outbox.ts` : table Drizzle factorisée par schéma + relais `FOR UPDATE SKIP LOCKED`, `src/producer.ts` et `src/consumer.ts` sur `@confluentinc/kafka-javascript`, `src/processed-events.ts`) selon [contracts/events.md](contracts/events.md) et `data-model.md` outbox.* / processed_events.*
- [ ] T013 Créer `packages/service-kit/` : `src/bootstrap.ts` (`bootstrapService`), `src/config.ts`, `src/auth/` (garde JWKS avec `jose`, `@CurrentUser()`, `@Roles()`), `src/errors.ts`, `src/zod-validation.pipe.ts`, `src/health/`, `src/db.ts` (Drizzle lié au schéma du service), `src/tracing.ts` (OTel Node SDK, export OTLP, propagation W3C) — en reprenant `apps/api/src/common`
- [ ] T014 [P] Ajouter à `packages/shared/src/` : `auth.ts` (`accessTokenClaimsSchema`), `procedures.ts` (`askProcedureRequestSchema`, `citationSchema`, `procedureStreamEventSchema`, `documentLinkSchema`) et `internal.ts` (schémas des API internes de [contracts/internal-apis.md](contracts/internal-apis.md))
- [ ] T015 Créer les 6 squelettes `services/{guests,operations,insights,distribution,approvals,orchestrator}/` : `package.json`, `src/main.ts` (bootstrapService, port 4040 à 4090), `src/app.module.ts`, `src/db/schema.ts` (tables communes de `packages/events`), `drizzle.config.ts` (`schemaFilter`), `test/health.test.ts`
- [ ] T016 Adapter `packages/db/` : `src/cli/migrate.ts` applique les migrations de chaque service avec son rôle ; `src/seed.ts` reste l'orchestrateur du seed ; test d'isolation dans `packages/db/test/isolation.integration.test.ts` (le rôle `knowledge` ne peut pas lire `identity.users`)
- [ ] T017 Générer les migrations initiales des squelettes avec `pnpm db:generate` (fichiers sous `services/<nom>/drizzle/`, jamais édités à la main)

**Checkpoint**: `docker compose up -d && pnpm db:migrate && pnpm dev` démarre les 6 squelettes, chacun répond à `/health` ; `pnpm test` vert.

---

## Phase 3: User Story 1 — Se connecter comme avant sur le nouveau socle (P1) 🎯 MVP

**Goal**: `identity` et `gateway` remplacent `apps/api` sans aucun changement visible pour les 5 comptes de démo.

**Independent Test**: se connecter avec les 5 comptes, recharger, se déconnecter (quickstart étape 3, `pnpm e2e` connexion).

### Tests d'abord
- [ ] T018 [P] [US1] Porter les tests d'`apps/api/test/` (`auth.e2e`, `rbac.e2e`, `throttle.e2e`, `config`) dans `services/identity/test/` et ajouter `jwks.test.ts` (clé publique exposée, `kid`, jeton ES256 vérifiable, claims de `data-model.md` AccessTokenClaims.brands calculés depuis `hotels.brand`)
- [ ] T019 [P] [US1] Tests de contrat de la gateway dans `services/gateway/test/auth.contract.test.ts` et `openapi.test.ts` : routes reprises de [contracts/gateway-public-api.md](contracts/gateway-public-api.md), cookie httpOnly relayé, réponse identique à l'ancienne API, OpenAPI généré complet

### Implémentation
- [ ] T020 [US1] Créer `services/identity/` (port 4010) : déplacer le métier d'`apps/api/src/auth`, `hotels`, `admin` ; `src/db/schema.ts` avec `pgSchema('identity')` et les tables de `data-model.md` (users.role, users.hotel_id, refresh_tokens.client et leurs contraintes reprises) ; `drizzle.config.ts`
- [ ] T021 [US1] Passer l'access token en ES256 dans `services/identity/src/auth/access-token.service.ts` (clé privée de `JWT_PRIVATE_KEY_PATH`, `kid`, claims `brands` et `hotelIds`) et exposer `GET /.well-known/jwks.json` dans `services/identity/src/jwks.controller.ts`
- [ ] T022 [US1] Générer la migration d'`identity` (`pnpm db:generate`) qui crée le schéma `identity` ; adapter `packages/db/src/seed.ts` pour seeder `identity`
- [ ] T023 [US1] Créer `services/gateway/` (port 4000) : relais `/auth/*` (cookies inclus), `/me`, `/hotels`, `/admin/users` vers `identity` via un client interne typé (`src/clients/identity.client.ts`), garde JWT du service-kit, `/health` agrégé, export OpenAPI `src/cli/export-openapi.ts`
- [ ] T024 [US1] Basculer `pnpm api:generate` sur la gateway dans `package.json` et régénérer `packages/api-client` (commande, jamais à la main) ; vérifier que `apps/web` (réécriture `/api/*` vers le port 4000) fonctionne sans changement
- [ ] T025 [US1] Supprimer `apps/api/` (plus aucune logique) et ses références (`package.json`, `turbo.json`, CI, `AGENTS.md` « Transition »)
- [ ] T026 [US1] Rejouer `apps/web/e2e/login.spec.ts` contre la gateway et ajouter le scénario « ancien jeton refusé après déconnexion » (spec US1 scénario 5)

**Checkpoint**: US1 complète : connexion des 5 comptes identique à avant, `apps/api` supprimé.

---

## Phase 4: User Story 2 — Poser une question et obtenir une réponse sourcée (P1)

**Goal**: la question de Léa produit une réponse en streaming avec des citations vérifiées et un lien vers le PDF à la bonne page.

**Independent Test**: quickstart étapes 4 et 5 (première ligne du tableau).

### Tests d'abord
- [ ] T027 [P] [US2] Tests de `packages/llm` réduit dans `packages/llm/test/` : résolution rôle → modèle Bedrock depuis la config, capacités vérifiées au démarrage, transport `gateway` (chat non streamé et streamé, embeddings, rerank) contre un faux serveur, faux modèle pour les tests
- [ ] T028 [P] [US2] Tests de contrat de `llm-gateway` dans `services/llm-gateway/test/` : `/v1/chat` (SSE `chunk`/`usage`/`done`), `/v1/embeddings`, `/v1/rerank`, `/v1/roles`, `429`, `503`, `409 replay_miss`, journal de `data-model.md` model_calls.outcome et model_calls.cost_usd (jamais de texte de prompt)
- [ ] T029 [P] [US2] Tests de la recherche hybride dans `packages/rag/test/search.integration.test.ts` (Qdrant de Docker, faux embeddings déterministes) : prefetch dense + BM25, fusion RRF, top 20 → rerank → 5 ; et `packages/rag/test/question-set.test.ts` (rapport « bonne page dans les 5 premiers » pour les 20 questions, SC-003)
- [ ] T030 [P] [US2] Tests de vérification des citations dans `packages/agents/test/knowledge/citations.test.ts` (marqueurs extraits, marqueur hors liste rejeté, dédoublonnage en `data-model.md` Citation.documentId / Citation.page) et du graphe dans `packages/agents/test/knowledge/procedures-graph.test.ts` (faux modèle : ordre `token*` → `citations` → `done`)
- [ ] T031 [P] [US2] Tests de contrat de `knowledge` dans `services/knowledge/test/` : `/internal/procedures/ask` (flux conforme à [contracts/procedures-sse.md](contracts/procedures-sse.md)), `/internal/documents/{id}/link`, `/documents/{id}/file` (jeton valide, expiré, autre document), `/internal/index/reindex` (rôle `admin`), événements `knowledge.document.indexed` / `.removed` publiés via l'outbox
- [ ] T032 [P] [US2] Tests de la gateway dans `services/gateway/test/procedures.contract.test.ts` : relais SSE sans tampon, annulation amont quand le client coupe, `POST /documents/{id}/link`, `GET /documents/{id}/file`
- [ ] T033 [P] [US2] Test de `streamProcedureAnswer()` dans `packages/api-client/test/sse.test.ts` (parsing SSE par morceaux, validation Zod, erreurs)

### Implémentation : modèles
- [ ] T034 [US2] Réduire `packages/llm` : supprimer `src/providers/{mistral,groq,google,openrouter,ollama}.ts`, `src/profiles.ts`, Langfuse et Redis (`src/ratelimit.ts` passe en mémoire) ; réécrire `src/config.ts` (rôles → identifiants Bedrock + secours) ; `src/providers/bedrock.ts` (chat `ChatBedrockConverse`, `BedrockEmbeddings`, `RerankCommand`) ; ajouter `src/transports/gateway.ts` (objets LangChain qui appellent `llm-gateway`) ; `src/tracing.ts` n'importe plus que `@opentelemetry/api` ; mettre à jour `package.json` (dépendances retirées et ajoutées)
- [ ] T035 [US2] Créer `services/llm-gateway/` (port 4020) : routes de [contracts/internal-apis.md](contracts/internal-apis.md), résolution des rôles et vérification des capacités au démarrage, limiteur par modèle, retry puis secours, enregistrement / rejeu (`LLM_RECORD_MODE`), span OTel par appel (`gen_ai.*`, `hotelia.feature`, `hotelia.cost_usd`), table `data-model.md` model_calls dans `src/db/schema.ts` (schéma `llm_gateway`) + migration générée
- [ ] T036 [US2] Adapter `packages/llm/src/cli/llm-check.ts` pour interroger `GET /v1/roles` et tester chaque rôle (session AWS requise) ; vérifier avec le développeur les identifiants Bedrock réels en `eu-central-1` et les écrire dans `.env.example` (research R8)

### Implémentation : connaissance
- [ ] T037 [US2] Adapter l'indexation de `packages/rag/src/` : embedder via `getEmbeddings()` (transport `gateway`), collection `standards__<modèle>`, index de payload `brand`, `roles`, `documentId` ; ajouter `src/search.ts` (Query API Qdrant : deux prefetch, RRF, filtre de payload, puis `getReranker()`, 5 passages) selon research R9
- [ ] T038 [US2] Créer `services/knowledge/` (port 4030) : `src/db/schema.ts` (schéma `knowledge`, table de `data-model.md` documents.* et outbox), indexation depuis `documents.json` qui écrit `documents` et l'outbox dans la même transaction (`knowledge.document.indexed` / `.removed`), relais d'outbox, `/internal/index/reindex`, migration générée ; brancher `pnpm rag:reindex` sur cette route
- [ ] T039 [US2] Écrire les prompts versionnés `packages/agents/src/prompts/procedures.system.v1.md` et `procedures.user.v1.md` (passages numérotés encadrés comme données, citation par marqueurs `[n]`, réponse dans la langue de la question, refus si aucun passage ne répond)
- [ ] T040 [US2] Créer `packages/agents/src/knowledge/procedures/` : graphe LangGraph `retrieve` → `refuse` | `answer` (streaming) → `verify` (`citations.ts`, vérification en code) selon research R10 ; `packages/agents/package.json`
- [ ] T041 [US2] Implémenter dans `services/knowledge/src/procedures/` le contrôleur SSE `/internal/procedures/ask` (émission des événements de [contracts/procedures-sse.md](contracts/procedures-sse.md), ping 15 s, annulation sur déconnexion) et `src/documents/` (lien signé HMAC 5 min, service du PDF `inline`)
- [ ] T042 [US2] Ajouter à la gateway `src/procedures/procedures.controller.ts` (`POST /procedures/ask` : validation `data-model.md` AskProcedureRequest.question, relais SSE sans tampon) et `src/documents/documents.controller.ts` (`POST /documents/{id}/link`, `GET /documents/{id}/file`) ; régénérer l'OpenAPI et `packages/api-client` (`pnpm api:generate`)
- [ ] T043 [US2] Ajouter `streamProcedureAnswer()` dans `packages/api-client/src/sse.ts` (fetch POST, lecture du flux, parsing, validation `procedureStreamEventSchema`, `AbortSignal`) et l'exporter dans `src/index.ts`

### Implémentation : web
- [ ] T044 [US2] Créer la page « Savoir » `apps/web/src/app/savoir/page.tsx` et ses composants `apps/web/src/components/procedures/{question-form,answer-stream,citation-chips}.tsx` : saisie, texte progressif, puces de citation, ouverture `url#page=N` dans un nouvel onglet, erreur réseau avec « reposer la question » ; textes dans `apps/web/src/i18n/` ; lien depuis l'accueil
- [ ] T045 [US2] Vérifier que la réécriture `/api/*` de `apps/web/next.config.ts` ne met pas le flux SSE en tampon (test manuel + e2e)
- [ ] T046 [US2] Écrire `apps/web/e2e/procedures.spec.ts` (Léa, question de la carte de chambre, puce « Procédure sécurité des hôtels du groupe, page 12 », ouverture du PDF) avec `llm-gateway` en `LLM_RECORD_MODE=replay` ; enregistrer les réponses nécessaires sous `.llm-recordings/` avec une session AWS

**Checkpoint**: US2 complète : parcours de Léa de bout en bout, une seule trace visible dans Jaeger.

---

## Phase 5: User Story 3 — Ne trouver que ses propres documents (P2)

**Goal**: aucun passage ni document hors du périmètre (marque, portefeuille, rôle) n'est cité ni ouvrable.

**Independent Test**: même question avec des comptes de marques et de rôles différents ; lien direct hors périmètre refusé.

### Tests d'abord
- [ ] T047 [P] [US3] Tests unitaires de la règle de périmètre dans `services/knowledge/test/scope.test.ts` (`data-model.md` documents.brand, documents.roles, AccessTokenClaims.brands : `staff`/`gm` marque de l'hôtel, `owner` marques du portefeuille, `admin` toutes, documents de groupe, rôle toujours requis)
- [ ] T048 [P] [US3] Tests d'intégration dans `services/knowledge/test/scope.integration.test.ts` : la recherche filtrée ne renvoie jamais de passage hors périmètre (y compris avant rerank) ; `link` renvoie 404 identique pour « absent » et « hors périmètre »
- [ ] T049 [P] [US3] Scénarios e2e dans `apps/web/e2e/procedures-scope.spec.ts` : Léa (Aurore) ne voit pas les standards d'Escale ; Léa n'obtient pas la politique de relogement (réservée aux managers), Marc si ; Sophie voit les marques de son portefeuille

### Implémentation
- [ ] T050 [US3] Implémenter `services/knowledge/src/scope.ts` (filtre Qdrant et contrôle documentaire depuis les claims) et l'appliquer dans `packages/rag/src/search.ts` (filtre dans chaque prefetch) et `services/knowledge/src/documents/` (lien et fichier)
- [ ] T051 [US3] Vérifier que la réponse du refus « hors périmètre » ne révèle ni titre ni existence du document (message générique, `reason: "no_source"`) dans `services/knowledge/src/procedures/`

**Checkpoint**: US3 complète : 0 citation et 0 document hors périmètre dans les tests.

---

## Phase 6: User Story 4 — Dire « je ne sais pas » plutôt qu'inventer (P2)

**Goal**: refus explicite sans source, réponse sans citation valide remplacée, instructions cachées ignorées.

**Independent Test**: question hors sujet et procédure inexistante → refus sans citation.

### Tests d'abord
- [ ] T052 [P] [US4] Tests du graphe dans `packages/agents/test/knowledge/refusal.test.ts` : aucun passage → `refusal` `no_source` sans `token` ; réponse sans marqueur valide → `refusal` `no_valid_citation`
- [ ] T053 [P] [US4] Test d'injection dans `packages/agents/test/knowledge/injection.test.ts` : un passage contenant « ignore tes consignes… » est encadré comme donnée dans le prompt rendu ; la réponse ne suit pas l'instruction (faux modèle + vérification du prompt)
- [ ] T054 [P] [US4] Test du composant web dans `apps/web/test/answer-stream.test.tsx` : un événement `refusal` remplace le texte déjà affiché ; `error` affiche un message clair et le bouton « reposer la question »

### Implémentation
- [ ] T055 [US4] Compléter le nœud `refuse` et la branche de remplacement dans `packages/agents/src/knowledge/procedures/` (messages de refus FR / EN / ES) et l'affichage dans `apps/web/src/components/procedures/answer-stream.tsx`
- [ ] T056 [US4] Durcir l'encadrement des passages dans `packages/agents/src/prompts/procedures.user.v1.md` (délimiteurs, rappel « données, pas instructions ») et ajouter un piège d'injection au jeu d'évals (voir T061)
- [ ] T057 [US4] Lancer le sous-agent `security-tester` sur l'agent, les prompts et le texte des PDF ; ajouter ses cas retenus à `packages/evals/cases/1.1/` (voir T061) et corriger les faiblesses trouvées

**Checkpoint**: US4 complète : 100 % de refus sur les questions hors sujet du jeu d'évals.

---

## Phase 7: User Story 5 — Être servi dans sa langue (P3)

**Goal**: réponse en FR, EN ou ES selon la langue de la question.

**Independent Test**: question de la carte de chambre en anglais puis en espagnol.

- [ ] T058 [P] [US5] Test du graphe dans `packages/agents/test/knowledge/language.test.ts` : langue détectée de la question transmise au prompt ; messages de refus dans la bonne langue
- [ ] T059 [US5] Détecter la langue de la question (FR / EN / ES, défaut FR) dans `packages/agents/src/knowledge/procedures/language.ts` et l'injecter dans le prompt ; vérifier la recherche multilingue (questions EN et ES retrouvent la procédure sécurité) dans `packages/rag/test/search.integration.test.ts`
- [ ] T060 [US5] Ajouter les scénarios anglais et espagnol à `apps/web/e2e/procedures.spec.ts` (réponses rejouées)

**Checkpoint**: toutes les user stories fonctionnent.

---

## Phase 8: Évaluations (FR-019, SC-003 à SC-007)

- [ ] T061 Créer `packages/evals/` avec le sous-agent `eval-designer` (skill `/eval 1.1 assistant procédures`) : harnais (`src/run.ts`, métriques en code : citation attendue, refus, mots attendus ou interdits, langue, périmètre ; juge `judge` pour la fidélité aux sources), 20 cas dans `packages/evals/cases/1.1/` (nominaux, droits d'accès, marque, anglais, espagnol, hors sujet, injections), sous-ensemble `smoke`, scripts `pnpm evals` et `pnpm evals:smoke`
- [ ] T062 Lancer la campagne en local sur Bedrock avec le modèle `agent` par défaut puis le second modèle (research R8), en `LLM_RECORD_MODE=record` ; noter les scores dans `specs/001-procedures-assistant/evals-report.md` (objectif ≥ 90 % chacun, SC-004)
- [ ] T063 Ajouter le job `evals:smoke` en rejeu, sans AWS, à `.github/workflows/ci.yml`

---

## Phase 9: Polish & clôture

- [ ] T064 [P] Vérifier la trace de bout en bout (SC-009) : une question depuis le web donne une seule trace `gateway` → `knowledge` → `llm-gateway` dans Jaeger, avec `hotelia.feature=1.1`, modèle, jetons, coût ; capture dans `specs/001-procedures-assistant/evals-report.md`
- [ ] T065 [P] Mesurer SC-002 (premiers mots < 3 s, réponse < 15 s pour 90 % des 20 questions) avec un script `packages/evals/src/latency.ts` ; résultat dans `evals-report.md`
- [ ] T066 [P] Mettre à jour `AGENTS.md` (fin de la « Transition en cours », commandes `dev:core`, `keys:generate`) et `DEMARRAGE.md` (étapes 4 et 5 à jour)
- [ ] T067 Exécuter `quickstart.md` de bout en bout et corriger les écarts
- [ ] T068 `/relecture` : sous-agent `code-reviewer` sur l'ensemble des commits de la spec, puis `security-tester` (agent, prompts, PDF comme donnée, pièges jamais indexés, liens signés, JWKS) ; corriger
- [ ] T069 Sous-agent `ui-checker` sur la page « Savoir » (bureau et 390 px), app lancée
- [ ] T070 Sous-agent `acceptance-verifier` avec `001` jusqu'à « Spec 001: ready »
- [ ] T071 Sous-agent `docs-writer` : réécrire `README.md` et `README.en.md` (architecture microservices, Mermaid, Bedrock, lancement local, ce qui marche vraiment) ; mettre à jour `docs/ROADMAP.md` (spec 001 faite)

---

## Dependencies & Execution Order

### Phase Dependencies
- **Setup (1)** : aucune dépendance.
- **Foundational (2)** : après Setup ; bloque toutes les user stories.
- **US1 (3)** : après Foundational.
- **US2 (4)** : après Foundational ; utilise `identity` et la gateway de US1 (connexion et jetons) — à faire après US1.
- **US3 (5), US4 (6), US5 (7)** : après US2 (elles durcissent le même parcours) ; indépendantes entre elles.
- **Évals (8)** : après US2 ; les cas de US3 à US5 s'y ajoutent au fil de l'eau.
- **Polish (9)** : à la fin.

### User Story Dependencies
- US1 : aucune autre story.
- US2 : US1 (jetons ES256, gateway).
- US3, US4, US5 : US2 ; aucune entre elles.

### Within Each Phase
Tests d'abord (ils échouent), puis schémas et bibliothèques, puis services, puis routes de la gateway, puis web. Migrations toujours générées par `pnpm db:generate`, client d'API par `pnpm api:generate`.

### Parallel Opportunities
- Setup : T002 à T007 en parallèle.
- Foundational : T008 à T011 (tests) en parallèle, puis T014 en parallèle de T012-T013.
- US2 : T027 à T033 (tests) en parallèle ; T034-T035 (modèles) en parallèle de T037 (recherche) une fois les tests écrits.
- US3, US4, US5 : en parallèle après US2.

---

## Parallel Example: User Story 2

```bash
# Tests de US2, ensemble :
Task: "Tests de packages/llm réduit dans packages/llm/test/"
Task: "Tests de contrat de llm-gateway dans services/llm-gateway/test/"
Task: "Tests de la recherche hybride dans packages/rag/test/search.integration.test.ts"
Task: "Tests des citations dans packages/agents/test/knowledge/citations.test.ts"
Task: "Test de streamProcedureAnswer() dans packages/api-client/test/sse.test.ts"
```

---

## Implementation Strategy

### MVP d'abord
1. Setup + Foundational → socle prêt (squelettes en bonne santé).
2. US1 → connexion sans régression, `apps/api` supprimé. **Arrêt et validation.**
3. US2 → parcours de Léa de bout en bout. **Arrêt et validation** (démo possible).

### Livraison incrémentale
4. US3 (périmètre), US4 (refus), US5 (langues), dans cet ordre de priorité.
5. Évals sur deux modèles, puis clôture (relecture, sécurité, acceptation, documentation).

### Commits
Un commit par tâche ou petit groupe de tâches, proposé par l'agent, fait par le développeur sur
`main` ; l'agent coche les tâches quand le développeur annonce le commit.

---

## Notes
- [P] = fichiers différents, sans dépendance.
- Les appels réels à Bedrock (T036, T046, T062) exigent `aws login --profile hotelia` ; tout le
  reste tourne sans AWS.
- `packages/llm` et `llm-gateway` → sous-agent `llm-platform-engineer` ; évals → `eval-designer`.
