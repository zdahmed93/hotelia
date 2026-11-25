# Hotelia

**Hotelia** (hôtel + IA) est le nom du projet : dépôt `hotelia`, paquets du monorepo en
`@hotelia/*`, application « Hotelia » sur le web et le mobile.

Projet vitrine personnel (concept, non affilié à Accor) : une app web (Next.js + PWA) et une app
mobile native (React Native / Expo, iOS et Android) avec des agents IA pour les équipes d'hôtel, les
directeurs et les propriétaires d'un grand groupe hôtelier.
Six pôles : 1 Savoir et langues · 2 Clients et fidélité · 3 Opérations · 4 Pilotage et données ·
5 Distribution agentique · 6 Socle IA.
Documents de référence, à lire quand la tâche le demande (ils ne sont pas chargés d'office) :
`docs/FONCTIONNALITES.md` (scénarios), `docs/SPEC.md` (spécification), `docs/ROADMAP.md`
(phases et critères d'acceptation), `docs/adr/0001-llm-multi-fournisseur.md` (LLM),
`docs/GRATUITE.md` (offres gratuites et limites vérifiées). Suivi du travail en cours :
`docs/phases/phase-NN.md` (plan validé de la phase, incréments cochés) et `docs/journal.md`.

## Conventions
- **Langue** : code, identifiants, commentaires, messages de commit, noms de branches et
  messages d'erreur techniques en **anglais**. Textes de l'interface en français (avec i18n
  prêt pour l'anglais). Documents de pilotage dans `docs/` en français. README public
  **bilingue français + anglais** (sous-agent `docs-writer`).
- **Repo GitHub privé** jusqu'à la phase 15 ; il sera rendu public une fois l'historique et le
  README propres. Ne jamais changer la visibilité du repo toi-même.
- **Git : c'est le développeur qui commite, jamais toi.** Ne lance jamais `git add`, `commit`,
  `push`, `merge`, `rebase`, `reset`, `checkout`, `switch`, `restore`, `stash`, `tag`, ni `gh pr`,
  sous aucune forme (`pnpm exec git …`, `git -C …`, `sh -c …`) : c'est bloqué par
  `.claude/settings.json` et par le hook `.claude/hooks/guard-git.sh`. Lecture seule permise
  (`git status`, `git diff`, `git log`). À chaque incrément stable, arrête-toi et propose :
  la liste des fichiers modifiés et un message de commit conventionnel en anglais
  (`feat(rag): add hybrid search`). Le développeur relit (`git diff`) et commite lui-même. Une
  branche et une PR par phase (`phase/02-procedures-assistant`), créées par le développeur : tu
  proposes le nom de branche, le titre et la description de la PR.

## Règles non négociables
- **Données 100 % fictives**, générées par `packages/fixtures`. Jamais de vraies données Accor,
  jamais de logo ni de charte Accor.
- **TypeScript strict partout** (`"strict": true`, pas de `any` non justifié).
- **Zod à chaque frontière** : entrées d'API, sorties d'outils, sorties LLM structurées.
- **Aucun code applicatif ne connaît le fournisseur de LLM.** Les agents, le RAG et les évals
  demandent un modèle par **rôle** (`router`, `agent`, `vision`, `judge`, `embedding`, `rerank`,
  `stt`) via `packages/llm` : `getChatModel("agent")`, `getEmbeddings()`, `getReranker()`,
  `getTranscriber()`. Interdit d'importer un SDK de
  fournisseur (`@langchain/mistralai`, `@langchain/aws`, etc.) en dehors de
  `packages/llm/src/providers/`.
- **Gratuit d'abord.** Le profil par défaut est `free`, et **toutes les fonctionnalités doivent
  marcher avec lui** (voir le tableau « Couverture gratuite » de l'ADR 0001). AWS (Bedrock,
  AgentCore, EventBridge) n'est jamais requis : c'est une option de démo, activée par config.
- **Économiser les quotas gratuits** : limiteur de débit par fournisseur côté client, cache
  sémantique, mode enregistrement / rejeu pour les tests et les démos, évals complètes en local
  seulement. La CI GitHub Actions tourne **sans clé d'API** : tests avec le fournisseur `fake`
  et évals en `LLM_RECORD_MODE=replay` ; un `evals:smoke` réel est optionnel (clés en secrets
  GitHub, déclenchement manuel).
- **Changer de fournisseur = changer la config** (`.env`), jamais le code. Un nouveau
  fournisseur = un nouveau fichier dans `providers/` + son entrée dans le registre, rien d'autre.
- **Pas de fonctionnalité propre à un fournisseur dans le chemin critique.** Si une fonction n'existe
  que chez l'un (ex. Bedrock Guardrails), elle est optionnelle et le projet a un équivalent
  indépendant du fournisseur (cf. ADR).
- **Les prompts sont des fichiers versionnés** dans `packages/agents/src/prompts/`, jamais des
  chaînes inline, et ne contiennent rien de spécifique à un modèle.
- **Aucune action à effet de bord sans validation humaine** : l'agent propose, l'humain approuve.
  Toute proposition passe par `packages/approvals`, y compris celles des agents proactifs.
- **Les calculs ne sont pas faits par le LLM** (prévisions, compensations, agrégats) : ils sont
  faits en code et testés ; le LLM explique, rédige et décide de l'ordre des outils.
- **L'IA ne génère jamais de code d'interface** : l'interface générative (6.9) choisit un
  composant du catalogue `packages/shared/genui` et remplit ses props validées par Zod.
- **Accès externe au serveur MCP (5.3) : lecture seule par défaut**, jeton personnel,
  périmètre de l'hôtel, journal d'audit ; toute action passe par la file de validation.
- **Text-to-SQL : lecture seule, toujours** (rôle Postgres dédié, vues filtrées par hôtel,
  une seule instruction `SELECT` validée avant exécution).
- **Un seul contrat d'API pour le web et le mobile** : NestJS génère l'OpenAPI,
  `packages/api-client` en est généré ; ni le web ni le mobile n'écrivent d'appel `fetch` à la
  main vers l'API. Toute logique métier est côté serveur : les deux interfaces restent minces.
- **Rien de secret dans les apps clientes** : aucune clé de fournisseur LLM dans le web ni dans
  le mobile (les variables `NEXT_PUBLIC_*` et `EXPO_PUBLIC_*` sont publiques). Tout appel à
  l'IA passe par l'API.
- **Secrets** : uniquement via variables d'environnement / AWS Secrets Manager. Ne jamais
  committer de `.env` (seulement `.env.example`). Un **seul `.env`, à la racine**, chargé
  explicitement par chaque app (`dotenv-cli` dans les scripts, `loadEnvConfig` dans
  `next.config`, `app.config` pour Expo) ; pas de commentaire en fin de ligne dans `.env`.

## Stack
- **Versions** : Node 24 (`.nvmrc`, `engines`), pnpm 12 (`packageManager`), TypeScript 6.0
  (typescript-eslint ne prend pas encore en charge TypeScript 7), **React 19.3 aligné sur Expo
  SDK 58** (catalogue pnpm, une seule copie de React pour le web et le mobile)
- **Web** : Next.js (App Router) + React + Tailwind + shadcn/ui, PWA installable (manifeste,
  Web Push), TanStack Query, Recharts pour les graphiques, formulaires React Hook Form + Zod,
  React Flow (`@xyflow/react`) pour la salle de contrôle des agents
- **Mobile** : Expo (React Native) + Expo Router + NativeWind, TanStack Query,
  `expo-secure-store` (tokens), `expo-notifications` (notifications locales dans Expo Go ;
  push distant seulement dans une development build Android),
  `expo-image-picker` (photos), `expo-audio` (enregistrement), `expo-speech` (synthèse vocale),
  `fetch` d'Expo en streaming ou `react-native-sse` pour les réponses en direct,
  persistance TanStack Query (AsyncStorage ou `expo-sqlite`) pour le mode hors ligne.
  Cibles : **iOS (développement sur iPhone avec Expo Go)** et Android ; distribution gratuite
  par EAS Update (QR code à ouvrir dans Expo Go) et APK Android via EAS Build. Le projet reste
  sur la version de SDK Expo prise en charge par l'Expo Go de l'App Store (sinon l'app ne
  s'ouvre pas sur l'iPhone). Aucune fonctionnalité ne doit exiger un build natif iOS.
- **API** : NestJS 12 (ESM, Express 5 ; REST + SSE pour le streaming), OpenAPI 3.1 généré
  depuis les schémas Zod de `packages/shared` (`z.toJSONSchema`, pas de DTO en classes),
  `packages/api-client` typé (openapi-typescript + openapi-fetch) partagé web / mobile. Le code
  passe par esbuild (`node --import tsx/esm`, Vitest), qui n'émet pas les métadonnées de
  décorateurs : **toute dépendance injectée l'est avec `@Inject(...)` explicite**. Ne pas
  lancer l'API avec la commande `tsx` (elle charge `@nestjs/core` deux fois)
- **Authentification** : JWT maison dans NestJS — access token court (15 min) + refresh token
  (7 jours, rotation, révocable en base), mots de passe hachés avec argon2, garde de rôles
  NestJS, limiteur de tentatives (`@nestjs/throttler`) sur `/auth/*` ; web : refresh token en
  cookie httpOnly, l'API étant appelée via la réécriture `/api/*` de Next.js (même domaine :
  Safari et PWA gardent le cookie), client généré avec `baseUrl: "/api"` ; mobile : la connexion
  envoie `client: "mobile"`, les tokens sont renvoyés dans la réponse et rangés dans
  `expo-secure-store`
- Agents : LangGraph.js (un superviseur + un agent par fonctionnalité, rangés par pôle)
- **LLM : multi-fournisseur via les intégrations LangChain.js**, derrière `packages/llm`
  - Gratuits pour le dev : Google Gemini (AI Studio), Groq, Mistral (formule gratuite : ne
    jamais activer le pay-as-you-go), OpenRouter
    (modèles `:free`), Ollama en local (installé nativement sur le Mac, hors Docker)
  - Option pour la démo finale : Claude via Amazon Bedrock (crédits AWS Free Tier)
- Exécution des agents : en local (process Node) par défaut ; Amazon Bedrock AgentCore
  (Runtime, Memory, Gateway) en option de démo si tu as des crédits AWS
- MCP : `apps/mcp-server` (SDK TypeScript officiel MCP) exposant PMS, fidélité, avis simulés
- RAG : Qdrant (dense + sparse, recherche hybride), reranking
- Données : PostgreSQL avec **Drizzle ORM** (schéma en TypeScript, migrations `drizzle-kit`,
  vues SQL en lecture seule pour le text-to-SQL)
- Observabilité : **Langfuse Cloud, offre Hobby gratuite** (50 000 unités / mois, 30 jours
  d'historique, sans carte) — traces taguées par fournisseur et modèle, coût, latence ;
  échantillonnage configurable (`LANGFUSE_SAMPLE_RATE`) pour rester dans le quota. Auto-hébergement
  possible en option (profil compose `observability`, lourd : ClickHouse, MinIO…)
- Sécurité : garde-fous maison (détection d'injection + masquage PII) + Bedrock Guardrails
  en option quand le fournisseur est Bedrock ; RBAC (staff / gm / owner / admin)
- Événements : bus local (Postgres ou BullMQ + Redis) en dev, Amazon EventBridge sur AWS
- Mémoire long terme : Postgres par défaut, AgentCore Memory en option
- Rapports PDF : `@react-pdf/renderer` ; e-mails : SMTP (Mailpit en local)
- Voix : transcription via le rôle `stt` (Whisper chez Groq ou en local), synthèse vocale via
  l'API Web Speech du navigateur
- Infra : Docker Compose (local et prod), GitHub Actions ; AWS CDK uniquement pour l'option AWS
- **Hébergement de la démo (gratuit)** : backend complet (API, worker, serveur MCP, Postgres,
  Qdrant, Redis) sur une VM gratuite Oracle Cloud Always Free (**ARM64** : images Docker
  multi-architecture obligatoires) avec `docker-compose.prod.yml` et **Caddy**
  (HTTPS automatique) ; web sur **Vercel** (offre Hobby : usage personnel non commercial, ce qui
  convient à un projet vitrine) ; mobile distribué par EAS Update (Expo Go, iOS et Android) et en APK (EAS Build)
- Tests : Vitest (back + web), Jest + React Native Testing Library (mobile), Playwright (e2e
  web), suite d'évals LLM dans `packages/evals`

## Structure du monorepo (pnpm workspaces + Turborepo)
```
apps/
  web/          Next.js (PWA) : un espace par pôle, salle de contrôle des agents, admin
                (Modèles, Démo d'attaque, jetons d'accès MCP), rendu de l'interface générative
  mobile/       Expo (React Native) : les fonctionnalités de terrain (voir SPEC, « Interfaces »),
                rendu de l'interface générative, mode hors ligne
  api/          NestJS (auth JWT, routes métier, SSE, OpenAPI)
  worker/       agents proactifs : consomme les événements et la planification (6.2)
  mcp-server/   serveur MCP (PMS, fidélité, avis, stocks, chambres, objets trouvés,
                petit-déjeuner simulés) ; usage interne + point d'accès distant sécurisé (5.3)
  third-party-agent/  client MCP « agent IA tiers » pour la démo 5.2
packages/
  shared/       schémas Zod et types partagés (back, web, mobile), dont genui/ : catalogue des
                composants de l'interface générative (6.9)
  api-client/   client typé généré depuis l'OpenAPI, utilisé par le web et le mobile
  db/           schéma Drizzle, migrations drizzle-kit, seed des comptes de démo
  llm/          couche multi-fournisseur, routage, cache sémantique (voir ci-dessous)
  agents/       graphes LangGraph rangés par pôle :
                  knowledge/ (1.1 RAG, 1.2 formation, 1.3 interprète)
                  guests/ (2.1 briefing, 2.2 avis, 2.3 surbooking)
                  operations/ (3.1 pannes, 3.2 stocks, 3.3 explication prévision,
                               3.4 rapport vocal, 3.5 livraison, 3.6 inspection)
                  insights/ (4.2 text-to-SQL, 4.3 rapport hebdomadaire)
                  distribution/ (5.1 audit)
                  supervisor/ (6.1)  + prompts/
  approvals/    file de validation, historique, mémoire des corrections (6.3)
  events/       bus d'événements abstrait : local (Postgres/BullMQ) ou EventBridge (6.2)
  rag/          ingestion PDF, chunking, Qdrant, reranking
  forecast/     prévision du petit-déjeuner, calcul pur sans LLM (3.3)
  analytics/    text-to-SQL : schéma documenté, validation SQL, exécution lecture seule (4.2)
  guardrails/   détection d'injection, masquage PII, catalogue d'attaques (6.5)
  reports/      génération des rapports PDF (4.3)
  agent-events/ flux des événements d'exécution des agents pour la salle de contrôle (6.8)
  fixtures/     générateur de données fictives
  evals/        jeux de tests par fonctionnalité, LLM-as-judge, benchmark des fournisseurs
deploy/         docker-compose.prod.yml, Caddyfile, scripts de sauvegarde et de déploiement
infra/          stacks AWS CDK (option AWS uniquement)
docs/           FONCTIONNALITES, SPEC, ROADMAP, ADR, schéma d'architecture
tooling/        outillage du dépôt (tests des règles ESLint d'architecture)
```

Les numéros de fonctionnalités (1.1, 2.3…) de `docs/FONCTIONNALITES.md` sont la référence
commune : utilise-les dans les noms de branches, les commits et les tags Langfuse
(`feature:2.3`).

### `packages/llm`
```
src/
  config.ts          lit et valide (Zod) LLM_PROFILE + surcharges par rôle depuis l'env
  profiles.ts        profils prêts à l'emploi : free, local, bedrock, mixed
  registry.ts        fournisseur → fabrique de modèle chat / embeddings + capacités
  providers/         mistral.ts, groq.ts, google.ts, openrouter.ts, ollama.ts, bedrock.ts, fake.ts
  capabilities.ts    toolCalling, structuredOutput, vision, streaming, contextWindow, audio
  models.ts          getChatModel(role), getEmbeddings(), getReranker(), getTranscriber()
                     — seule API publique
  ratelimit.ts       limiteur par fournisseur (requêtes/min, tokens/min, requêtes/jour) +
                     compteur de quota consommé (affiché dans l'écran « Modèles »)
  resilience.ts      retry avec backoff sur 429/5xx, puis chaîne de fallback (withFallbacks)
  recording.ts       mode LLM_RECORD_MODE : off | record | replay (réponses enregistrées sur
                     disque, rejouées sans appel réseau : tests e2e, démos, CI)
  routing.ts         routeur de complexité : demande simple → rôle léger, complexe → rôle capable
  cache.ts           cache sémantique (embeddings + seuil), invalidation par source, jamais de PII
  tracing.ts         Langfuse via OpenTelemetry : initTracing() appelée une fois au démarrage
                     de chaque process serveur, shutdownTracing(), callbacks LangChain ; tags
                     provider/model/role/feature/hotel, coût évité. Seul fichier autorisé à
                     importer @langfuse/* et @opentelemetry/* (règle ESLint)
```
Au démarrage, `getChatModel(role)` vérifie que le modèle choisi a les capacités requises par le
rôle (ex. `vision` pour le tri de photos, `toolCalling` pour `agent`) et échoue avec un message
clair sinon.

## Commandes
- `pnpm i` — installer
- `docker compose up -d` — Postgres, Qdrant, Redis, Mailpit (Langfuse auto-hébergé :
  `--profile observability`, sinon Langfuse Cloud). Ollama n'est pas dans Docker : il tourne
  nativement sur le Mac (`ollama serve`, `OLLAMA_BASE_URL=http://localhost:11434`)
- `pnpm db:migrate` / `pnpm db:seed` — appliquer les migrations Drizzle / créer les 12 hôtels
  fictifs et les 5 comptes de démo (Léa et Nadia en `staff`, Marc, Sophie, admin ; mot de passe
  `DEMO_PASSWORD`) ; `pnpm db:generate` après un changement de
  `packages/db/src/schema.ts` ; `pnpm db:studio` pour explorer la base. Port de Postgres :
  `HOTELIA_PG_PORT` (si un Postgres natif occupe déjà 5432)
- `pnpm dev` — lancer API, worker, serveur MCP et web en dev
- `pnpm mobile` — lancer l'app mobile (`expo start`), à ouvrir dans Expo Go sur l'iPhone (QR code)
- `pnpm mobile:tunnel` — idem sur un réseau qui isole les appareils (Wi-Fi d'entreprise) : Expo
  en `--tunnel` + tunnel Cloudflare vers l'API, injecté dans `EXPO_PUBLIC_API_URL`
- `pnpm api:generate` — régénérer l'OpenAPI et `packages/api-client` après un changement d'API
- `pnpm test` — tests unitaires
- `pnpm e2e` — tests Playwright du web (en local seulement : Postgres démarré, migré et seedé ;
  l'API et le web sont lancés s'ils ne tournent pas déjà)
- `pnpm lint && pnpm typecheck`
- `pnpm evals` — évals complètes avec le profil courant (en local)
- `pnpm evals:smoke` — sous-ensemble rapide (≤ 20 appels), celui que lance la CI
- `pnpm rag:reindex` — réindexer après un changement de modèle d'embeddings
- `pnpm evals:bench` — mêmes évals sur plusieurs profils, tableau comparatif qualité/latence/coût
- `pnpm llm:check` — ping de chaque rôle avec le profil courant (clé, quota, capacités)
- `pnpm fixtures:generate` — régénérer les données fictives
- `pnpm events:emit <type>` — déclencher un événement à la main (démo des agents proactifs)
- `pnpm attacks:replay` — rejouer le catalogue d'attaques

Changer de fournisseur : `LLM_PROFILE=free pnpm dev` (défaut), `LLM_PROFILE=local pnpm dev`
(hors ligne avec Ollama natif ; `stt` et `rerank` locaux pas encore implémentés : utiliser
`LLM_STT=groq:…` et `LLM_RERANK=none`), `LLM_PROFILE=mixed pnpm dev` (Claude sur Bedrock pour les agents).
Un seul rôle : `LLM_AGENT=groq:openai/gpt-oss-120b pnpm dev`.

## Façon de travailler
- Une phase de la roadmap à la fois. Commencer par un plan, le faire valider, puis implémenter.
- TDD sur la logique métier et les outils d'agents ; tests de contrat sur l'API.
- Les tests unitaires n'appellent jamais un vrai LLM : utiliser le fournisseur `fake` du registre.
  Les tests e2e (Playwright) tournent en `LLM_RECORD_MODE=replay`.
- Chaque nouvel agent ou prompt arrive avec au moins 5 cas dans `packages/evals`, et doit
  passer avec au moins deux fournisseurs différents.
- À partir de la phase 5, une fonctionnalité marquée 📱 dans la SPEC n'est finie que lorsqu'elle
  marche sur le web **et** sur le mobile.
- Mobile : tester chaque écran sur l'iPhone (Expo Go).
- Mobile : le développeur change de réseau (domicile, bureau de l'ESN, client) : **jamais d'IP
  en dur**. URL de l'API résolue dans cet ordre : `EXPO_PUBLIC_API_URL` si définie, sinon IP du
  PC déduite de `Constants.expoConfig.hostUri` en développement ; `pnpm mobile:tunnel` pour les
  Wi-Fi d'entreprise qui isolent les appareils.
- **Notifications (règle vérifiée)** : depuis le SDK 53, Expo Go ne reçoit plus de
  notifications push distantes, et une app iOS qui en reçoit exige un compte Apple Developer
  payant. Donc, gratuitement : **sur iPhone**, l'app Expo affiche des **notifications locales**
  (programmées, par ex. le briefing de 7 h, et déclenchées quand l'app récupère la file) et le
  **vrai push passe par la PWA** (Web Push, iOS 16.4+, une fois ajoutée à l'écran d'accueil) ;
  **sur Android**, push distant possible avec une development build EAS (gratuite) + Firebase
  Cloud Messaging (gratuit). Le push natif iOS est une option payante, hors périmètre.
- Mobile : la configuration Metro pour le monorepo pnpm se fait et se vérifie avant tout écran ;
  si un paquet natif pose problème avec pnpm, préférer `node-linker=hoisted` pour
  `apps/mobile` plutôt que de bricoler.
- Petits incréments, chacun avec un message de commit conventionnel proposé (`feat(llm): ...`),
  commité par le développeur. Une PR par phase, ouverte et fusionnée par le développeur.
- **Suivi de phase** : le plan validé est écrit dans `docs/phases/phase-NN.md` (incréments en
  cases à cocher, critères d'acceptation). Quand le développeur annonce un commit : cocher
  l'incrément dans ce fichier et ajouter une ligne à `docs/journal.md`
  (`- AAAA-MM-JJ · phase N, incrément K · résumé · <hash>`).
- **Hygiène du contexte** : après chaque incrément commité, le développeur fait `/clear` ; le hook
  SessionStart réinjecte la branche, les fichiers non commités, la phase en cours et la fin du
  journal. `/context` si la session s'allonge ; `/compact <consigne>` plutôt qu'une compaction
  automatique en plein incrément.
- **Hooks** (`.claude/hooks/`, déclarés dans `.claude/settings.json`) : formatage Prettier +
  ESLint après chaque écriture de fichier ; typecheck + `vitest related` sur les fichiers
  modifiés avant la fin d'une réponse (le hook Stop renvoie l'erreur : la corriger, ne jamais la
  contourner) ; blocage des commandes git d'écriture. Les fichiers générés (`pnpm-lock.yaml`,
  migrations `packages/db/drizzle/`, `packages/api-client` généré, `packages/fixtures/generated/`)
  ne s'éditent jamais à la main : passer par leur commande.
- Décisions d'architecture notables : un ADR court dans `docs/adr/` (skill `/write-adr`).

## Sous-agents (`.claude/agents/`)
| Sous-agent | Quand l'utiliser | Modifie le code ? |
|---|---|---|
| `llm-platform-engineer` | tout ce qui touche `packages/llm` (fournisseurs, profils, bascule, quotas, cache, routage, enregistrement / rejeu) | oui |
| `mobile-expo-specialist` | tout ce qui touche `apps/mobile` (écrans, Expo Go sur iPhone, push, caméra, audio, hors ligne, Metro) | oui |
| `eval-designer` | évals d'un agent ou d'un prompt (skill `/eval`) | oui (`packages/evals`) |
| `code-reviewer` | avant chaque commit important (skill `/relecture`) | non |
| `security-tester` | après un agent, un prompt, un outil MCP ou une entrée externe | non |
| `ui-checker` | après un écran web, via Playwright (l'app doit tourner) | non |
| `acceptance-verifier` | fin de chaque phase, avec son numéro | non |
| `docs-writer` | README bilingue, ADR, schémas, fin de phase et phase 15 | oui (docs) |

Skills (`.claude/skills/`) : `/phase N` enchaîne ces sous-agents dans le bon ordre (lancé par
le développeur seulement) ; `/preflight N` vérifie l'environnement et la cohérence du kit avant
une phase, sans rien modifier ; `/relecture` relit avant un commit (le nom évite de masquer
`/review` intégré) ; `/eval <fonctionnalité>` ; `/write-adr <sujet>` rédige un ADR numéroté.
Backlog de l'outillage : `docs/outillage-claude-code.md`.

## Serveurs MCP pour le développement (`.mcp.json`)
- **Context7** : avant d'utiliser l'API d'une librairie (Expo, React Native, Next.js, NestJS,
  LangGraph.js, LangChain.js, Drizzle, MCP SDK, Langfuse…), consulte sa documentation à jour
  via Context7 plutôt que ta mémoire : ces librairies évoluent vite.
- **Playwright** : pour vérifier un écran web ou un parcours dans un vrai navigateur (sous-agent
  `ui-checker`). Ne remplace pas les tests Playwright du repo.

## Définition de « fini »
lint + typecheck + tests + evals verts (sur le profil `free` au minimum), traces visibles dans
Langfuse avec le bon tag fournisseur, README de la phase à jour, critères d'acceptation cochés.

## Erreurs fréquentes
- Postgres natif déjà sur 5432 : le Postgres de Docker écoute sur `HOTELIA_PG_PORT` (5433 sur le
  Mac du développeur).
- NestJS + esbuild : pas de métadonnées de décorateurs, donc `@Inject(...)` explicite ; jamais la
  commande `tsx` pour lancer l'API.
- Playwright : titres de tests uniques (deux comptes `staff`, Léa et Nadia : inclure le nom).
- Regex Unicode : garder les échappements (`̀-ͯ`), jamais les caractères combinants
  collés dans le source.
- faker peut tirer des noms de vraies marques (Hilton, Hyatt) : passer par `randomName` et
  `REAL_HOTEL_BRANDS` (`packages/fixtures/src/brand-guard.ts`).
- `gemini-3.8-flash` : 20 requêtes/jour, réservé à la vision ; ne jamais le consommer en tests.
- `/rewind` n'annule que les modifications faites par les outils d'édition de la session
  principale : ni Bash (générateurs, `pnpm …`, formatage des hooks), ni les sous-agents.

# Compact instructions
Lors d'une compaction, garde : la phase et l'incrément en cours, les fichiers modifiés non
commités, les décisions validées par le développeur, les commandes de vérification et leur dernier
résultat, le message de commit proposé s'il n'est pas encore commité. Laisse de côté les sorties
complètes de commandes et le contenu des fichiers déjà relus.
