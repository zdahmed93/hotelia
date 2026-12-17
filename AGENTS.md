# Hotelia — instructions pour les agents de code

**Hotelia** (hôtel + IA) est le nom du projet : dépôt `hotelia`, paquets du monorepo en
`@hotelia/*`, application « Hotelia » sur le web et le mobile.

Projet vitrine personnel (concept, non affilié à un groupe hôtelier réel) : une app web (Next.js + PWA) et une app
mobile native (React Native / Expo, iOS et Android) avec des agents IA pour les équipes d'hôtel, les
directeurs et les propriétaires d'un grand groupe hôtelier.
Six pôles : 1 Savoir et langues · 2 Clients et fidélité · 3 Opérations · 4 Pilotage et données ·
5 Distribution agentique · 6 Socle IA.

**La constitution `.specify/memory/constitution.md` prime sur tout** : principes non négociables,
contraintes techniques, méthode de travail, gouvernance. Lis-la avant toute tâche. Ce fichier
donne les consignes de travail au quotidien et ne peut pas la contredire.

Documents de référence, à lire quand la tâche le demande (ils ne sont pas chargés d'office) :
`docs/FONCTIONNALITES.md` (scénarios), `docs/SPEC.md` (exigences par fonctionnalité),
`docs/ROADMAP.md` (ordre des specs à écrire), `docs/COUTS.md` (crédits et coûts AWS),
`specs/NNN-<nom>/` (spec, plan, recherche, contrats et tâches de chaque fonctionnalité).
Référence commune des agents de code (Claude Code via `CLAUDE.md`, Codex, Antigravity, Vibe) ;
réglages propres à chaque outil : `docs/agents-ia.md`.

## Conventions
- **Langue** : code, identifiants, commentaires, messages de commit et messages d'erreur
  techniques en **anglais**. Textes de l'interface en français (avec i18n prêt pour l'anglais).
  Specs (`specs/`) et documents de `docs/` en **français**. README public **bilingue**.
- **Repo GitHub privé** jusqu'à la spec « Vitrine » ; il sera rendu public une fois l'historique
  et le README propres. Ne jamais changer la visibilité du repo toi-même.
- **Git : on travaille sur `main`, et c'est le développeur qui commite, jamais toi.** Ne lance
  jamais `git add`, `commit`, `push`, `merge`, `rebase`, `reset`, `checkout`, `switch`,
  `restore`, `stash`, `tag`, `rm`, ni `gh pr`, sous aucune forme (`pnpm exec git …`,
  `git -C …`, `sh -c …`) : chaque agent le bloque par sa propre configuration
  (`docs/agents-ia.md`). Lecture seule permise (`git status`, `git diff`, `git log`). À chaque
  tâche ou groupe de tâches stable, arrête-toi et propose la liste des fichiers modifiés et un
  message de commit conventionnel en anglais (`feat(knowledge): add hybrid search`). Le
  développeur relit (`git diff`) et commite lui-même.

## Règles non négociables (résumé de la constitution)
Données 100 % fictives · TypeScript strict et Zod à chaque frontière (API, appels entre
services, événements, sorties d'outils et de modèles) · microservices à frontières strictes (un
schéma Postgres par service, HTTP + Kafka, outbox, consommateurs idempotents) · IA 100 % AWS :
Bedrock seul fournisseur, demandé par rôle via `packages/llm`, AgentCore en déploiement ·
validation humaine de toute action à effet de bord (service `approvals`) · calculs en code, pas
par le LLM ; l'IA ne génère jamais de code d'interface · lecture seule par défaut (text-to-SQL,
accès MCP externe), RBAC et périmètre par hôtel · aucun secret dans le web ni le mobile ·
tests d'abord, évals pour chaque agent ou prompt, CI sans identifiants AWS · coûts maîtrisés ·
traces de bout en bout · web et mobile au même niveau. Le détail et les justifications sont dans
la constitution ; en cas de doute, c'est elle qui tranche.

Points pratiques qui en découlent :
- Seul `packages/llm/src/providers/` importe le SDK AWS ou LangChain pour Bedrock ; ailleurs,
  `getChatModel(role)`, `getEmbeddings()`, `getReranker()`, `getTranscriber()`. Rôles :
  `router`, `agent`, `vision`, `judge`, `embedding`, `rerank`, `stt`. Changer de modèle = changer
  la config, jamais le code.
- Les prompts sont des fichiers versionnés dans `packages/agents/src/prompts/`, jamais des
  chaînes inline, sans rien de spécifique à un modèle.
- **Un agent ne lit ni ne modifie jamais `.env`** (ni ses variantes) : `.env.example` documente
  les variables. Un seul `.env`, à la racine, chargé explicitement par chaque app ou service
  (`dotenv-cli`, `loadEnvConfig`, `app.config` pour Expo) ; pas de commentaire en fin de ligne.
  Accès AWS en local par l'utilisateur IAM du développeur et `aws login` (profil `hotelia`,
  `AWS_PROFILE=hotelia`), jamais de clé longue durée ; en ligne, AWS Secrets Manager. Jamais
  AWS Organizations ni IAM Identity Center (passage au payant sans retour). Le pre-commit
  (lefthook) refuse un `.env` ou une clé d'API indexés.
- Les fichiers générés (`pnpm-lock.yaml`, migrations `drizzle/`, client d'API généré,
  `packages/fixtures/generated/`, `.specify/` hors constitution, skills `speckit-*`) ne
  s'éditent jamais à la main : passer par leur commande.

## Stack
- **Versions** : Node 24 (`.nvmrc`, `engines`), pnpm 12 (`packageManager`), TypeScript 6.0
  (typescript-eslint ne prend pas encore en charge TypeScript 7), **React 19.3 aligné sur Expo
  SDK 58** (catalogue pnpm, une seule copie de React pour le web et le mobile)
- **Web** : Next.js (App Router) + React + Tailwind + shadcn/ui, PWA installable (manifeste,
  Web Push), TanStack Query, Recharts, React Hook Form + Zod, React Flow (`@xyflow/react`) pour la
  salle de contrôle des agents
- **Mobile** : Expo (React Native) + Expo Router + NativeWind, TanStack Query,
  `expo-secure-store` (tokens), `expo-notifications` (notifications locales dans Expo Go ;
  push distant seulement dans une development build Android), `expo-image-picker`,
  `expo-audio`, `expo-speech`, `fetch` d'Expo en streaming ou `react-native-sse`, persistance
  TanStack Query pour le hors ligne. Cibles : **iOS (développement sur iPhone avec Expo Go)** et
  Android ; distribution par EAS Update (QR code dans Expo Go) et APK via EAS Build. Le projet
  reste sur la version de SDK prise en charge par l'Expo Go de l'App Store. Aucune
  fonctionnalité ne doit exiger un build natif iOS.
- **Services backend** : NestJS 12 dans chaque service (ESM, Express 5 ; REST + SSE). OpenAPI 3.1
  généré depuis les schémas Zod de `packages/shared` (`z.toJSONSchema`, pas de DTO en classes) ;
  la `gateway` publie l'OpenAPI unique d'où est généré `packages/api-client`
  (openapi-typescript + openapi-fetch), partagé web / mobile. Le code passe par esbuild
  (`node --import tsx/esm`, Vitest), qui n'émet pas les métadonnées de décorateurs : **toute
  dépendance injectée l'est avec `@Inject(...)` explicite**. Ne pas lancer un service avec la
  commande `tsx` (elle charge `@nestjs/core` deux fois)
- **Authentification** : service `identity` — access token court (15 min) + refresh token
  (7 jours, rotation, révocable en base), argon2, clés publiées en JWKS et vérifiées par les
  autres services, garde de rôles, `@nestjs/throttler` sur `/auth/*` ; web : refresh token en
  cookie httpOnly, la `gateway` étant appelée via la réécriture `/api/*` de Next.js (même
  domaine : Safari et PWA gardent le cookie), client généré avec `baseUrl: "/api"` ; mobile : la
  connexion envoie `client: "mobile"`, les tokens reviennent dans la réponse et vont dans
  `expo-secure-store`
- **Événements** : Apache Kafka (KRaft) avec `@confluentinc/kafka-javascript` ; Amazon MSK en
  ligne ; enveloppe Zod (`packages/events`), outbox, consommateurs idempotents ; tâches
  planifiées par le planificateur de l'`orchestrator`
- **IA** : Amazon Bedrock (modèles de chat, vision, embeddings, Rerank), Amazon Transcribe
  (`stt`), Bedrock Guardrails + garde-fous maison ; région `eu-central-1`. Agents : LangGraph.js
  (un superviseur + un agent par fonctionnalité, rangés par pôle), en process Node en local et
  sur Bedrock AgentCore (Runtime, Gateway, Identity, Memory, Observability) une fois déployés
- **RAG** : Qdrant (vecteurs denses Bedrock + BM25 de Qdrant, recherche hybride), reclassement
- **Données** : PostgreSQL avec **Drizzle ORM** (un schéma par service, migrations
  `drizzle-kit`, vues SQL en lecture seule pour le text-to-SQL) ; RDS en ligne
- **Observabilité** : OpenTelemetry propagé entre services et à travers Kafka, vers CloudWatch et
  AgentCore Observability en ligne, vers Jaeger en local (`http://localhost:16686`) ; tags
  modèle, rôle, fonctionnalité, hôtel, coût
- **Rapports et e-mails** : `@react-pdf/renderer` ; SMTP (Mailpit en local, SES en ligne)
- **Voix** : transcription par le rôle `stt` (Amazon Transcribe), synthèse vocale par l'API Web
  Speech du navigateur et `expo-speech`
- **Infra** : Docker Compose en local (Postgres, Kafka, Qdrant, Mailpit, Jaeger) ; GitHub Actions ;
  déploiement de la démo par AWS CDK (`infra/`) : ECS Fargate ARM, ECR, MSK, RDS, ALB,
  AgentCore, Amplify Hosting (web), Route 53, SES, CloudWatch. `cdk deploy` et `cdk destroy`
  sont lancés par le développeur. Images Docker multi-architecture (ARM64)
- **Tests** : Vitest (services + web), Jest + React Native Testing Library (mobile), Playwright
  (e2e web), évals LLM dans `packages/evals`

## Structure du monorepo (pnpm workspaces + Turborepo)
Cible de la constitution. **Transition en cours** : jusqu'à la fin de la spec 001, le backend
est encore `apps/api` et `packages/llm` contient l'ancienne couche multi-fournisseur ; la spec
001 les découpe et les réduit à Bedrock.
```
services/
  gateway/       BFF du web et du mobile : JWT, limiteur, relais (dont SSE), OpenAPI unique
  identity/      comptes, JWT, refresh tokens, rôles, JWKS
  llm-gateway/   accès Bedrock centralisé : quotas, bascule, cache, enregistrement / rejeu
  knowledge/     pôle 1 : RAG (Qdrant), formation, interprète
  guests/        pôle 2 : briefing, avis, surbooking
  operations/    pôle 3 : pannes, stocks, prévision, rapport vocal, livraisons, inspections
  insights/      pôle 4 : modèle de lecture, text-to-SQL, rapports PDF
  distribution/  pôle 5 : outils MCP (PMS, fidélité, avis, stocks…), audit, accès MCP externe
  approvals/     file de validation, historique, mémoire des corrections (6.3)
  orchestrator/  superviseur (6.1), agents proactifs et planificateur (6.2), flux de la salle
                 de contrôle (6.8)
apps/
  web/           Next.js (PWA) : un espace par pôle, salle de contrôle, admin (Modèles, Démo
                 d'attaque, jetons d'accès MCP), rendu de l'interface générative
  mobile/        Expo : fonctionnalités de terrain (SPEC, « Interfaces »), hors ligne
  third-party-agent/  client MCP « agent IA tiers » pour la démo 5.2
packages/
  shared/        schémas Zod et types partagés (contrats d'API et d'événements), dont genui/
  service-kit/   socle technique commun aux services (config, auth JWKS, traces, santé)
  api-client/    client typé généré depuis l'OpenAPI de la gateway
  db/            helpers Drizzle communs, seed des comptes de démo
  llm/           modèles Bedrock par rôle (voir ci-dessous)
  agents/        graphes LangGraph rangés par pôle (knowledge/, guests/, operations/,
                 insights/, distribution/, supervisor/) + prompts/
  events/        enveloppe, outbox, producteurs et consommateurs Kafka
  rag/           ingestion PDF, découpage, Qdrant, reclassement
  forecast/      prévision du petit-déjeuner, calcul pur sans LLM (3.3)
  analytics/     text-to-SQL : schéma documenté, validation SQL, exécution lecture seule (4.2)
  guardrails/    détection d'injection, masquage PII, catalogue d'attaques (6.5)
  reports/       rapports PDF (4.3)
  agent-events/  événements d'exécution des agents pour la salle de contrôle (6.8)
  fixtures/      générateur de données fictives
  evals/         jeux de tests par fonctionnalité, LLM-as-judge, benchmark des modèles
infra/          stacks AWS CDK du déploiement de la démo
specs/          specs Spec Kit (une par fonctionnalité ou groupe de fonctionnalités)
.specify/       constitution, modèles et scripts de Spec Kit
docs/           FONCTIONNALITES, SPEC, ROADMAP, COUTS, guides
tooling/        outillage du dépôt (tests des règles ESLint d'architecture, hooks git)
```

Les numéros de fonctionnalités (1.1, 2.3…) de `docs/FONCTIONNALITES.md` sont la référence
commune : cite-les dans les specs, les commits et les tags des traces (`feature:2.3`).

### `packages/llm`
```
src/
  config.ts          lit et valide (Zod) le modèle Bedrock de chaque rôle depuis l'env
  registry.ts        rôle → fabrique de modèle (chat, embeddings, rerank, stt) + capacités
  providers/         bedrock.ts, transcribe.ts, fake.ts (faux modèle des tests)
  capabilities.ts    toolCalling, structuredOutput, vision, streaming, contextWindow, audio
  models.ts          getChatModel(role), getEmbeddings(), getReranker(), getTranscriber()
                     — seule API publique
  resilience.ts      retry avec backoff sur limitation et 5xx, puis bascule vers un autre
                     modèle Bedrock du même rôle
  recording.ts       LLM_RECORD_MODE : off | record | replay (réponses enregistrées sur disque,
                     rejouées sans appel réseau : tests e2e, démos, CI)
  routing.ts         routeur de complexité : demande simple → modèle léger, complexe → capable
  cache.ts           cache sémantique (embeddings + seuil), invalidation par source, jamais de PII
  tracing.ts         OpenTelemetry : initTracing() une fois au démarrage de chaque process,
                     shutdownTracing(), callbacks LangChain ; seul fichier autorisé à importer
                     @opentelemetry/* (règle ESLint)
```
Le limiteur de débit et les quotas vivent dans le service `llm-gateway`. Au démarrage,
`getChatModel(role)` vérifie que le modèle choisi a les capacités requises par le rôle (ex.
`vision` pour le tri de photos, `toolCalling` pour `agent`) et échoue avec un message clair sinon.

## Commandes
- `pnpm i` — installer
- `docker compose up -d` — Postgres, Kafka, Qdrant, Mailpit, Jaeger
- `aws login --profile hotelia` (dans son terminal, par le développeur) — session AWS pour
  appeler Bedrock en développement ; les tests et la CI n'en ont pas besoin
- `pnpm db:migrate` / `pnpm db:seed` — appliquer les migrations / créer les 12 hôtels fictifs
  et les 5 comptes de démo (Léa et Nadia en `staff`, Marc, Sophie, admin ; mot de passe
  `DEMO_PASSWORD`) ; `pnpm db:generate` après un changement de schéma ; `pnpm db:studio`.
  Port de Postgres : `HOTELIA_PG_PORT` (si un Postgres natif occupe déjà 5432)
- `pnpm dev` — lancer les services et le web en dev
- `pnpm mobile` — lancer l'app mobile (`expo start`), à ouvrir dans Expo Go sur l'iPhone
- `pnpm mobile:tunnel` — idem sur un réseau qui isole les appareils (Wi-Fi d'entreprise)
- `pnpm api:generate` — régénérer l'OpenAPI et `packages/api-client` après un changement d'API
- `pnpm test` — tests unitaires ; `pnpm e2e` — tests Playwright du web (local : Postgres démarré,
  migré et seedé ; réponses des modèles rejouées)
- `pnpm lint && pnpm typecheck`
- `pnpm evals` — évals complètes sur Bedrock (en local, à la demande : consomme des crédits)
- `pnpm evals:smoke` — sous-ensemble rapide, rejoué par la CI sans identifiants AWS
- `pnpm evals:bench` — mêmes évals sur plusieurs modèles Bedrock, tableau qualité/latence/coût
- `pnpm rag:reindex` — réindexer après un changement de modèle d'embeddings
- `pnpm llm:check` — ping de chaque rôle avec sa config (session AWS, modèle, capacités)
- `pnpm fixtures:generate` — régénérer les données fictives
- `pnpm events:emit <type>` — publier un événement à la main (démo des agents proactifs)
- `pnpm attacks:replay` — rejouer le catalogue d'attaques
- `specify` — CLI de Spec Kit (`specify check`, `specify integration upgrade`) ; le cycle se
  pilote par les skills `speckit-*`

Changer de modèle pour un rôle : `LLM_AGENT=<id de modèle Bedrock> pnpm dev` (ou dans `.env`).

## Façon de travailler
- **Spec Kit** : une fonctionnalité à la fois, dans l'ordre de `docs/ROADMAP.md`.
  `/speckit-specify` (le quoi et le pourquoi) → `/speckit-clarify` → `/speckit-plan` (le
  comment, porte « Constitution Check ») → `/speckit-tasks` → `/speckit-analyze` →
  `/speckit-implement`. Le développeur valide la spec, puis le plan, avant toute ligne de code.
- **Décisions** : une décision propre à une fonctionnalité va dans le `research.md` de sa spec
  (décision, justification, alternatives) ; un principe qui vaut pour tout le projet est proposé
  comme amendement de la constitution (`/speckit-constitution`), validé par le développeur. Pas
  d'ADR.
- **Tâches** : `tasks.md` fait foi après un `/clear` ou une compaction ; il se termine toujours
  par des tâches de clôture (relecture, test de sécurité si un agent ou une entrée externe
  change, vérification d'acceptation, documentation). Quand le développeur annonce un commit,
  coche les tâches correspondantes dans `tasks.md`.
- TDD sur la logique métier et les outils d'agents ; tests de contrat sur chaque API et chaque
  événement. Les tests unitaires n'appellent jamais Bedrock (faux modèle) ; les tests e2e
  tournent en `LLM_RECORD_MODE=replay`.
- Chaque nouvel agent ou prompt arrive avec au moins 5 cas dans `packages/evals`, et doit passer
  avec au moins deux modèles Bedrock différents.
- Une fonctionnalité marquée 📱 dans la SPEC n'est finie que lorsqu'elle marche sur le web
  **et** sur le mobile. Mobile : tester chaque écran sur l'iPhone (Expo Go).
- Mobile : le développeur change de réseau : **jamais d'IP en dur**. URL de l'API résolue par
  `EXPO_PUBLIC_API_URL` si définie, sinon IP du PC déduite de `Constants.expoConfig.hostUri` en
  développement ; `pnpm mobile:tunnel` pour les Wi-Fi d'entreprise.
- **Notifications (règle vérifiée)** : depuis le SDK 53, Expo Go ne reçoit plus de push
  distant, et une app iOS qui en reçoit exige un compte Apple Developer payant. Donc : **sur
  iPhone**, notifications **locales** dans l'app Expo et **vrai push par la PWA** (Web Push,
  iOS 16.4+) ; **sur Android**, push distant possible avec une development build EAS + Firebase
  Cloud Messaging. Le push natif iOS est hors périmètre.
- Mobile : la configuration Metro pour le monorepo pnpm se fait et se vérifie avant tout écran ;
  si un paquet natif pose problème avec pnpm, préférer `node-linker=hoisted` pour
  `apps/mobile` plutôt que de bricoler.
- **Avant de rendre la main** : formater (Prettier) et linter (ESLint) les fichiers touchés,
  puis lancer `pnpm typecheck` et les tests liés ; corriger une erreur, ne jamais la contourner.

## Procédures partagées (`.agents/skills/*/SKILL.md`)
Skills Spec Kit `speckit-*` (générés par `specify`) ; procédures maison `preflight`,
`relecture`, `eval`, `graphify`. Les procédures maison citent des sous-agents de Claude Code :
un autre agent fait ces étapes lui-même.

## Outils recommandés (serveurs MCP)
- **Context7** : avant d'utiliser l'API d'une librairie ou d'un service (Expo, React Native,
  Next.js, NestJS, LangGraph.js, LangChain.js, Drizzle, MCP SDK, Kafka, AWS SDK, Bedrock,
  AgentCore, CDK…), consulte sa documentation à jour via Context7 plutôt que ta mémoire.
- **Playwright** : vérifier un écran web dans un vrai navigateur (ne remplace pas les tests e2e).
- **Graphify** : pour une question d'architecture ou de dépendances, lis d'abord
  `graphify-out/GRAPH_REPORT.md` ou lance `graphify query "…"` (skill `graphify`).
Où les déclarer : `docs/agents-ia.md`.

## Erreurs fréquentes
- Postgres natif déjà sur 5432 : le Postgres de Docker écoute sur `HOTELIA_PG_PORT` (5433 sur le
  Mac du développeur).
- NestJS + esbuild : pas de métadonnées de décorateurs, donc `@Inject(...)` explicite ; jamais la
  commande `tsx` pour lancer un service.
- Playwright : titres de tests uniques (deux comptes `staff`, Léa et Nadia : inclure le nom).
- Regex Unicode : garder les échappements (`\u0300-\u036f`), jamais les caractères combinants
  collés dans le source.
- faker peut tirer des noms de vraies marques (Hilton, Hyatt) : passer par `randomName` et
  `REAL_HOTEL_BRANDS` (`packages/fixtures/src/brand-guard.ts`).
- Bedrock : un identifiant de modèle ou un profil d'inférence peut ne pas exister en
  `eu-central-1` ; vérifier dans la console ou avec `pnpm llm:check` avant de l'ajouter à la
  config, jamais en dur dans le code.
- Session AWS expirée (`ExpiredToken`) : le développeur relance `aws login --profile hotelia` ;
  un agent ne
  touche jamais aux identifiants.
