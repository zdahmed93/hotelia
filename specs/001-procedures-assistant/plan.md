# Implementation Plan: Socle de la plateforme et assistant procédures (1.1)

**Branch**: aucune (travail sur `main`) | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-procedures-assistant/spec.md`

## Summary

Poser le socle microservices de la constitution (10 services NestJS sous `services/`, un schéma
Postgres et un rôle par service, Kafka avec outbox, traces OpenTelemetry de bout en bout) et le
prouver par le parcours de Léa : une question posée sur la page web « Savoir » traverse
`gateway` → `knowledge` → `llm-gateway` → Bedrock, et la réponse revient en streaming SSE avec des
citations vérifiées en code (document + page), un refus explicite sans source et un lien qui
ouvre le PDF à la page citée. L'authentification de l'API actuelle (`apps/api`) est extraite
dans `identity` (JWT signés en asymétrique, publiés en JWKS) ; `packages/llm` est réduit à
Bedrock ; `packages/rag` est repris (extraction et indexation existantes) avec des embeddings
Bedrock, une recherche hybride Qdrant (dense + BM25, fusion RRF) filtrée par marque et rôle, puis
le Rerank de Bedrock. Décisions et alternatives : [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 6.0 (strict), Node 24, ESM

**Primary Dependencies**: NestJS 12 (Express 5) ; Zod 4 (`z.toJSONSchema` → OpenAPI 3.1) ;
LangChain.js (`@langchain/core`, `@langchain/aws` : `ChatBedrockConverse`, `BedrockEmbeddings`) ;
`@aws-sdk/client-bedrock-agent-runtime` (Rerank) ; LangGraph.js ; `@qdrant/js-client-rest` ;
Drizzle ORM + `drizzle-kit` ; `@confluentinc/kafka-javascript` ; `jose` (JWKS) ; OpenTelemetry
SDK Node ; Next.js 16 + TanStack Query (web) ; openapi-typescript + openapi-fetch (client)

**Storage**: PostgreSQL 18 (une base, un schéma + un rôle par service) ; Qdrant 1.20 (passages,
dense + BM25) ; Kafka KRaft (événements) ; PDF des procédures sur disque
(`packages/fixtures/generated/`), servis par `knowledge`

**Testing**: Vitest (unitaires, contrats avec supertest, intégration sur Postgres / Kafka / Qdrant
de Docker) ; Playwright (e2e web, réponses de modèles rejouées) ; `packages/evals` (20 cas,
enregistrement / rejeu, deux modèles Bedrock)

**Target Platform**: Mac du développeur (Docker Compose + process Node) ; CI GitHub Actions
(Linux, sans identifiants AWS) ; déploiement AWS hors périmètre (spec 004)

**Project Type**: monorepo web : 10 services backend + application web + bibliothèques partagées

**Performance Goals**: premiers mots en < 3 s et réponse complète en < 15 s pour 90 % des
questions (SC-002) ; bonne page dans les 5 premiers passages pour les 20 questions (SC-003)

**Constraints**: CI sans identifiants AWS (FR-018) ; aucun service ne lit le schéma d'un autre ;
Bedrock seul fournisseur, en `eu-central-1` ; coûts Bedrock minimisés (rejeu, petits modèles pour
le routage) ; 10 questions / minute / utilisateur, 500 caractères (FR-013)

**Scale/Scope**: 5 comptes de démo, 12 hôtels, ~15 PDF (~54 passages), 1 utilisateur à la fois
en démo ; 10 services dont 4 avec de la logique dans cette spec

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principe | Vérification dans ce plan | Statut |
|---|---|---|
| I. Données fictives | corpus = PDF générés par `packages/fixtures` ; pièges d'évals jamais indexés (FR-016) | ✅ |
| II. Contrats typés | Zod sur l'API publique, les appels entre services, l'enveloppe des événements et les sorties de modèles ; OpenAPI unique de la `gateway` → `packages/api-client` ; utilitaire SSE typé dans le client | ✅ |
| III. Microservices | 10 services sous `services/`, schéma + rôle Postgres chacun, HTTP + Kafka, outbox + consommateurs idempotents, socle `packages/service-kit`, aucun code métier partagé | ✅ |
| IV. IA 100 % AWS par rôle | `packages/llm` réduit à Bedrock + faux modèle ; services → `llm-gateway` par rôle ; SDK AWS seulement dans `packages/llm/src/providers/` ; prompts versionnés ; `eu-central-1` ; AgentCore non requis en local | ✅ |
| V. Validation humaine | aucune action à effet de bord dans cette spec (lecture et réponse seulement) | ✅ (sans objet) |
| VI. Le code calcule | citations vérifiées en code ; réponse sans citation valide → refus ; aucune interface générée | ✅ |
| VII. Moindre privilège | filtre marque + rôle dans la recherche et le service des PDF ; JWT vérifié par chaque service ; liens de PDF signés et courts ; texte des PDF encadré comme donnée | ✅ |
| VIII. Secrets | clés de signature JWT et accès AWS hors du code (`.env` local, profil `aws login`) ; rien dans le web | ✅ |
| IX. Tests et évals | TDD sur recherche, citations, filtres ; contrats par service ; 20 évals avec deux modèles ; CI en rejeu sans AWS | ✅ |
| X. Coûts | rejeu, rate limit dans `llm-gateway`, petits modèles où suffisant, évals complètes à la demande | ✅ |
| XI. Observabilité | OTel dans `service-kit`, `traceparent` HTTP et Kafka, une trace par question, tags `feature`, `role`, `model`, coût | ✅ |
| XII. Web et mobile | 1.1 est 📱 mais livrée **web seulement** (décision du développeur, FR-021) | ⚠️ écart justifié ci-dessous |

**Après la phase 1 (design)** : contrats et modèle de données relus contre les principes II, III,
IV et VII — aucun nouvel écart. Seul l'écart XII demeure, justifié dans Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/001-procedures-assistant/
├── plan.md              # ce fichier
├── research.md          # décisions et alternatives (phase 0)
├── data-model.md        # entités, schémas par service, événements (phase 1)
├── quickstart.md        # parcours de vérification (phase 1)
├── contracts/           # API publique, API internes, SSE, événements (phase 1)
├── checklists/          # qualité de la spec
└── tasks.md             # créé par /speckit-tasks
```

### Source Code (repository root)

```text
services/
├── gateway/        # BFF : routes publiques, vérif. JWT, limiteur, relais SSE, OpenAPI unique
├── identity/       # extrait de apps/api : login, refresh, logout, me, hotels, admin, JWKS
├── llm-gateway/    # rôles → Bedrock : chat (stream), embeddings, rerank ; quotas, rejeu, coûts
├── knowledge/      # documents, indexation, recherche hybride, agent procédures, PDF signés
├── guests/         # squelette : santé, schéma, rôle, outbox
├── operations/     # squelette
├── insights/       # squelette
├── distribution/   # squelette
├── approvals/      # squelette
└── orchestrator/   # squelette
    (chaque service : src/{main.ts, app.module.ts, …}, drizzle/ (migrations générées),
     src/db/schema.ts, test/, package.json @hotelia/<nom>)

apps/
└── web/            # page « Savoir » (question, réponse en streaming, puces de citation)
    (apps/api supprimé une fois identity et gateway en place)

packages/
├── service-kit/    # NOUVEAU : bootstrap NestJS, config Zod, auth JWKS, OTel, santé, Drizzle
├── events/         # NOUVEAU : enveloppe Zod, outbox (table + relais), consommateur idempotent
├── agents/         # NOUVEAU : knowledge/procedures (graphe LangGraph) + prompts/
├── evals/          # NOUVEAU : harnais, 20 cas 1.1, enregistrements
├── llm/            # réduit : providers bedrock + fake ; transport « gateway » pour les services
├── rag/            # repris : extraction, découpage, indexation (Bedrock) + recherche hybride
├── shared/         # + schémas procédures (question, événements SSE, citations), JWT claims
├── api-client/     # régénéré depuis l'OpenAPI de la gateway + utilitaire SSE
├── db/             # helpers communs + orchestration du seed (identity, knowledge)
└── fixtures/       # inchangé (PDF, documents.json, pièges)

docker-compose.yml  # Postgres, Kafka (KRaft), Qdrant, Mailpit, Jaeger ; Redis et Langfuse retirés
.github/workflows/ci.yml  # + services Kafka et Qdrant, tests en rejeu, sans AWS
```

**Structure Decision**: structure cible de la constitution (`services/`, `apps/`, `packages/`).
`pnpm-workspace.yaml` ajoute `services/*`. Les ports locaux sont fixes : `gateway` 4000 (déjà la
cible de la réécriture `/api/*` du web), `identity` 4010, `llm-gateway` 4020, `knowledge` 4030,
puis 4040 à 4090 pour les squelettes. `apps/api` est retiré à la fin de l'extraction (aucune
logique n'y reste).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Principe XII : 1.1 (📱) livrée sur le web seulement | l'app mobile n'existe pas encore ; la créer ici (Metro + pnpm, connexion, écran) doublerait une spec déjà très grosse (socle + 1.1). Décision du développeur du 2026-12-17 (FR-021). L'écran mobile de 1.1 est une tâche explicite de la spec 005 ; le contrat SSE et le client sont conçus pour le mobile dès maintenant | créer l'app mobile ici : retarde la preuve du socle et mélange deux risques (monorepo Expo, microservices) dans une seule spec |
| 6 services squelettes sans logique | la constitution (option A du 2026-12-17) pose tout le découpage dès maintenant ; les squelettes valident le socle commun (démarrage, santé, schéma, rôle, outbox) et évitent de le refaire à chaque spec | créer chaque service avec sa première fonctionnalité : contraire à la décision du développeur |
