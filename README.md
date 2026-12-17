# Hotelia

**Français** · [English](README.en.md)

Hotelia (hôtel + IA) est un assistant IA pour les équipes d'hôtel, les directeurs et les
propriétaires d'un grand groupe hôtelier multi-marques : une application web (Next.js, PWA) et
une application mobile (Expo, iOS et Android), branchées sur une même API et sur des agents IA
qui proposent des actions qu'un humain valide.

> **Projet vitrine personnel.** Hotelia est un concept, **non affilié à Accor** ni à aucun
> groupe hôtelier. Toutes les données (hôtels, marques, clients, avis) sont **100 % fictives**.
> Aucun logo ni aucune charte graphique d'un groupe réel n'est utilisé.

## Sommaire

- [Pourquoi](#pourquoi)
- [État du projet](#état-du-projet)
- [Captures d'écran](#captures-décran)
- [Architecture](#architecture)
- [Gratuit d'abord](#gratuit-dabord)
- [Démarrage rapide](#démarrage-rapide)
- [Changer de fournisseur de LLM](#changer-de-fournisseur-de-llm)
- [Choix de sécurité](#choix-de-sécurité)
- [Tests et CI](#tests-et-ci)
- [Documentation](#documentation)
- [Licence](#licence)

## Pourquoi

Le personnel d'un hôtel passe du temps à chercher une procédure dans des centaines de pages de
normes, à répondre aux avis, à gérer les imprévus (surbooking, pannes, livraisons) et à remplir
des rapports. Hotelia vise ces tâches, avec trois principes :

- **l'IA propose, l'humain valide** : aucune action à effet de bord sans approbation ;
- **les calculs sont faits en code** (prévisions, compensations, agrégats), pas par le LLM ;
- **tout fonctionne avec des offres gratuites** ; changer de fournisseur de LLM est un
  changement de configuration, pas de code.

### Les 6 pôles

| Pôle | Pour qui | Fonctionnalités |
|---|---|---|
| 1. Savoir et langues | réception, nouveaux employés | assistant procédures (RAG), formation, interprète de réception |
| 2. Clients et fidélité | directeur | briefing fidélité, réponses aux avis, gestion du surbooking |
| 3. Opérations | réception, gouvernante, directeur | pannes en photo, stocks, anti-gaspillage du petit-déjeuner, rapport vocal, contrôle de livraison, inspection de chambre |
| 4. Pilotage et données | propriétaire, directeur | tableau de bord, questions en langage naturel sur les données (text-to-SQL), rapport hebdomadaire |
| 5. Distribution agentique | directeur, groupe | audit « lisible par l'IA », agent IA tiers qui réserve via MCP, copilote dans Claude ou ChatGPT |
| 6. Socle IA | tous | orchestrateur, agents proactifs, file de validation, multi-fournisseur, sécurité, observabilité, hors ligne, salle de contrôle, interface générative |

Détail des scénarios : [`docs/FONCTIONNALITES.md`](docs/FONCTIONNALITES.md) ·
spécification : [`docs/SPEC.md`](docs/SPEC.md).

### Les 5 utilisateurs (comptes de démo)

| Persona | Rôle | Ce qu'il fait |
|---|---|---|
| Léa, réceptionniste (hôtel AUR-LYS-01) | `staff` | pose des questions, accueille les clients, signale des problèmes |
| Nadia, réceptionniste (hôtel AUR-LYS-01) | `staff` | idem ; deuxième compte `staff` |
| Marc, directeur d'hôtel (hôtel AUR-LYS-01) | `gm` | reçoit les propositions de l'IA et les valide |
| Sophie, propriétaire de plusieurs hôtels (portefeuille de 5 hôtels) | `owner` | suit les résultats, en lecture seule |
| Admin | `admin` | gère les modèles d'IA et la sécurité |

## État du projet

> **Changement de cap (17 décembre 2026).** Le projet suit désormais **Spec Kit** et vise une
> architecture **microservices 100 % AWS** : Kafka, Amazon Bedrock seul fournisseur de modèles,
> Bedrock AgentCore, déploiement sur des services AWS gérés. Les règles et leurs justifications
> sont dans la constitution ([`.specify/memory/constitution.md`](.specify/memory/constitution.md)).
> La suite de ce README décrit encore le code actuel (API unique, couche LLM multi-fournisseur
> gratuite) ; il sera réécrit à la fin de la spec 001, qui fait la migration.

**Phases 0 et 1 terminées : fondations, couche LLM multi-fournisseur et données fictives.** Les fonctionnalités
métier des pôles 1 à 5 sont **à venir** : voir [`docs/ROADMAP.md`](docs/ROADMAP.md)
(phase 2 : assistant procédures, phase 3 : avis et file de
validation, phase 4 : serveur MCP et orchestrateur, etc.).

Ce qui fonctionne aujourd'hui :

| Brique | Contenu |
|---|---|
| Web (`apps/web`) | Next.js + Tailwind + shadcn/ui + TanStack Query ; écran de connexion, accueil par rôle (nom, rôle, hôtels visibles), session conservée au rechargement, déconnexion ; textes en français via un dictionnaire prêt pour l'anglais |
| API (`apps/api`) | NestJS 12 (ESM, Express 5) : `/auth/login`, `/auth/refresh`, `/auth/logout`, `/me`, `/hotels`, `/admin/users` (admin seulement), `/health` ; documentation OpenAPI sur `/docs` |
| Authentification | JWT maison : access token de 15 min, refresh token de 7 jours avec rotation et détection de réutilisation, mots de passe hachés avec argon2, garde de rôles, limiteur de tentatives sur `/auth/*` |
| Contrat d'API | OpenAPI 3.1 généré depuis les schémas Zod de `packages/shared` ; client typé `packages/api-client` (openapi-typescript + openapi-fetch) utilisé par le web, sans `fetch` écrit à la main |
| Données (`packages/db`) | Drizzle ORM : utilisateurs, hôtels, portefeuille des propriétaires, refresh tokens ; migrations `drizzle-kit` ; seed des 12 hôtels fictifs, du portefeuille de Sophie et des 5 comptes de démo |
| Données fictives (`packages/fixtures`) | générateur déterministe de données 100 % fictives : `generateDataset({ seed, anchorDate })`. Produit 3 marques et 12 hôtels (dont 4 voisins), des membres, chambres, disponibilités et réservations (avec des nuits en surbooking), des avis (dont 6 pièges), des tickets, stocks et commandes, 12 mois de petit-déjeuner et de gaspillage avec la météo, des fiches hôtel pour l'audit 5.1, 15 PDF de procédures, 4 bons de livraison en image, 20 rapports vocaux (texte) dont 6 enregistrements audio, et des photos (4 pannes, 6 chambres). Détails ci-dessous |
| LLM (`packages/llm`) | 7 rôles (`router`, `agent`, `vision`, `judge`, `embedding`, `rerank`, `stt`) ; profils `free` (défaut), `local`, `mixed`, `bedrock` ; surcharge par rôle ; vérification des capacités au démarrage ; chaînes de repli entre fournisseurs gratuits ; limiteur de débit par fournisseur ; quota restant avec sa source ; enregistrement / rejeu ; sortie structurée Zod ; traces Langfuse ; `pnpm llm:check` |
| Garde-fous d'architecture | règles ESLint : SDK de fournisseurs interdits hors `packages/llm/src/providers/`, Langfuse et OpenTelemetry interdits hors `tracing.ts`, `@hotelia/llm` interdit dans les apps clientes (testées dans `tooling/eslint`) |
| CI | GitHub Actions : format, lint, typecheck, tests, vérification que le client d'API est à jour, build du web ; aucune clé d'API |

Pas encore branché : l'API n'appelle pas encore de LLM (première utilisation en phase 2,
assistant procédures). Qdrant, Redis et Mailpit sont démarrés par Docker Compose ; seul Redis
sert déjà (compteur de quota des fournisseurs).

## Captures d'écran

Phase 0 : connexion et accueil du directeur. **Note : la capture de connexion date de la phase 0 et montre 4 comptes ; il y en a 5 depuis la phase 1 (Nadia a été ajoutée).** Un GIF de démo web et mobile est prévu en
phase 15.

| Connexion | Accueil de Marc (`gm`) |
|---|---|
| ![Écran de connexion avec les 4 comptes de démo](docs/assets/phase0-login.png) | ![Accueil du directeur : rôle, hôtel, fonctionnalités à venir](docs/assets/phase0-home-gm.png) |

## Architecture

État actuel (phase 0). Les traits pointillés sont prévus mais pas encore branchés.

```mermaid
flowchart LR
  browser["Navigateur"] --> web["apps/web<br/>Next.js"]
  web -- "/api/* (réécriture, même origine)" --> api["apps/api<br/>NestJS"]
  api --> pg[("PostgreSQL<br/>Drizzle")]
  api -.->|"phase 2"| llm["packages/llm<br/>rôles et profils"]
  check["pnpm llm:check"] --> llm
  llm --> redis[("Redis<br/>compteur de quota")]
  llm --> free["Fournisseurs gratuits<br/>Gemini · Groq · Mistral · OpenRouter"]
  llm -.-> opt["Options<br/>Ollama local · Claude sur Bedrock"]
  llm -.->|"OpenTelemetry"| langfuse["Langfuse Cloud<br/>(Hobby)"]
  api -.->|"phase 2"| qdrant[("Qdrant")]
```

Le navigateur n'appelle jamais l'API directement : Next.js réécrit `/api/*` vers NestJS. Le
cookie de rafraîchissement reste donc sur le même domaine (Safari et PWA le conservent) et
aucune règle CORS n'est nécessaire. Aucune clé de fournisseur de LLM n'est présente côté
client : tout appel à l'IA passera par l'API.

### Structure du dépôt (ce qui existe aujourd'hui)

```
apps/
  api/          NestJS : auth JWT, RBAC, OpenAPI (/docs), santé
  web/          Next.js : connexion, accueil par rôle, tests Vitest et Playwright
packages/
  shared/       schémas Zod partagés (auth, réponses d'API)
  api-client/   client typé généré depuis l'OpenAPI
  db/           schéma Drizzle, migrations, seed des hôtels et des comptes de démo
  fixtures/     générateur de données fictives, PDF, images, audio (voir ci-dessous)
  llm/          couche LLM multi-fournisseur (seule porte d'entrée vers les modèles)
tooling/        tests des règles ESLint d'architecture, environnement des tests de base
docker/         scripts d'initialisation Postgres, configuration Langfuse auto-hébergé
docs/           fonctionnalités, spécification, roadmap, coûts
.github/        workflow de CI
docker-compose.yml   Postgres, Qdrant, Redis, Mailpit (+ Langfuse en profil optionnel)
```

Les dossiers `apps/mobile`, `apps/worker`, `apps/mcp-server`, `packages/agents`,
`packages/rag` et les autres paquets décrits dans la SPEC arrivent avec leurs phases.

## Gratuit d'abord

Le projet se développe et se démontre pour **0 €**. Le profil `free` est le profil par défaut,
et chaque phase est acceptée avec lui. AWS (Bedrock, AgentCore, EventBridge) n'est jamais
requis. *(Règle remplacée le 17 décembre 2026 : voir la constitution et
[`docs/COUTS.md`](docs/COUTS.md).)*

### Profil `free`

| Rôle | Modèle principal | Repli |
|---|---|---|
| `router` (routage, classification) | `groq:openai/gpt-oss-120b` | `google:gemini-3.5-flash-lite` → `mistral:ministral-8b-latest` |
| `agent` (agents métier, RAG) | `google:gemini-3.5-flash-lite` | `google:gemini-3.8-flash` → `mistral:ministral-8b-latest` → `groq:openai/gpt-oss-120b` ¹ → `openrouter:google/gemma-4-31b-it:free` |
| `vision` (photos) | `google:gemini-3.8-flash` | aucun par défaut (`LLM_VISION_FALLBACKS`) |
| `judge` (évals, notation) | `groq:openai/gpt-oss-120b` | aucun par défaut (`LLM_JUDGE_FALLBACKS`) |
| `embedding` | `mistral:mistral-embed` | jamais (vecteurs non comparables entre modèles) |
| `rerank` | `google:gemini-3.5-flash-lite` | aucun par défaut ; `LLM_RERANK=none` le désactive |
| `stt` (transcription) | `groq:whisper-large-v3` | jamais |

¹ Groq n'est essayé que si le prompt tient dans `GROQ_MAX_PROMPT_TOKENS`. Un fournisseur sans
clé est retiré des chaînes de repli au démarrage, avec un avertissement.

### Limites gratuites qui ont guidé ces choix

Relevées en **novembre 2026** ; ces offres changent souvent, à revérifier dans chaque console.

| Fournisseur | Limite | Source | Conséquence |
|---|---|---|---|
| Google `gemini-3.8-flash` | 5 req/min, **20 req/jour** | mesurée (429) | réservé à la vision |
| Google `gemini-3.5-flash-lite` | ~10 req/min, ~1 500 req/jour | annoncée | rôles `agent` et `rerank` (quota compté par modèle) |
| Groq `gpt-oss-120b` | 30 req/min, 1 000 req/jour, **8 000 tokens/min** | documentée | prompts courts seulement : routage, juge |
| Groq `whisper-large-v3` | 20 req/min, 2 000 req/jour | documentée | transcription |
| Mistral (formule gratuite, sans pay-as-you-go) | pas d'accès à `mistral-large` ; `ministral-8b` 2 req/min ; `mistral-embed` 60 req/min | mesurée | embeddings et repli seulement |
| OpenRouter (modèles `:free`) | 20 req/min, 50 req/jour | documentée | dernier recours |

Pour économiser ces quotas : limiteur de débit côté client (on attend plutôt que de recevoir
un 429), retry avec backoff puis bascule, quota restant lu dans les en-têtes (Groq, Mistral) ou
compté localement dans Redis (Google, OpenRouter), et mode rejeu pour les tests et les démos.
Décision d'origine : ADR 0001, remplacé par la constitution (consultable dans l'historique git).

### Mesures

Une exécution de `pnpm llm:check` (profil `free`, 24 novembre 2026, un seul appel par rôle :
ce n'est pas un benchmark) :

| Rôle | Modèle | Latence | Quota restant affiché | Source du quota |
|---|---|---|---|---|
| router | groq:openai/gpt-oss-120b | 243 ms | 999/1000 req/jour, 7669/8000 tokens/min | en-têtes |
| agent | google:gemini-3.5-flash-lite | 524 ms | 1497/1500 req/jour | compteur local (Redis) |
| vision | google:gemini-3.8-flash | échec | 429 : quota de 20 req/jour atteint | compteur local (Redis) |
| judge | groq:openai/gpt-oss-120b | 408 ms | 998/1000 req/jour | en-têtes |
| embedding | mistral:mistral-embed | 436 ms | 59/60 req/min | en-têtes |
| rerank | google:gemini-3.5-flash-lite | 766 ms | 1496/1500 req/jour | compteur local (Redis) |
| stt | groq:whisper-large-v3 | 261 ms | 1999/2000 req/jour | en-têtes |

L'échec de `vision` illustre la limite de 20 requêtes par jour de `gemini-3.8-flash`. Coût
dépensé à ce jour : 0 €. Le benchmark qualité / latence / coût par fournisseur
(`pnpm evals:bench`) et le calcul du coût évité sont **à venir** (phase 13).

## Démarrage rapide

### Prérequis

- Node 24 (fichier `.nvmrc`) ;
- pnpm 12 (champ `packageManager`, activé par `corepack enable`) ;
- Docker (Docker Desktop lancé).

### Lancer le projet

```bash
corepack enable
pnpm i
cp .env.example .env     # puis remplir les variables ci-dessous
docker compose up -d     # Postgres, Qdrant, Redis, Mailpit
pnpm db:migrate && pnpm db:seed
pnpm dev                 # API (port 4000) + web (port 3000)
```

Variables à remplir dans `.env` :

| Variable | Obligatoire pour | Valeur |
|---|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | démarrer l'API | deux valeurs différentes d'au moins 32 caractères : `openssl rand -base64 48` |
| `DATABASE_URL` | API, migrations, seed | la valeur par défaut convient avec Docker Compose |
| `GOOGLE_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY` | `pnpm llm:check` (profil `free`) | clés gratuites : [Google AI Studio](https://aistudio.google.com/apikey), [Groq](https://console.groq.com/keys), [Mistral](https://console.mistral.ai/) (ne jamais activer le pay-as-you-go) |
| `OPENROUTER_API_KEY` | facultatif | dernier repli de la chaîne `agent` |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | facultatif | sans clé, le traçage est désactivé sans erreur |
| `DEMO_PASSWORD` | seed | mot de passe des comptes de démo (défaut `hotelia-demo`) |

La connexion web ne demande aucune clé de LLM.

**Un Postgres natif occupe déjà le port 5432 ?** Définissez `HOTELIA_PG_PORT=5433` dans
`.env` et reportez le même port dans `DATABASE_URL` et `ANALYTICS_DATABASE_URL`, avant
`docker compose up -d`.

### Données fictives (`packages/fixtures`)

`pnpm fixtures:generate` recrée toutes les données de façon déterministe : mêmes `seed` et
`anchorDate`, mêmes fichiers (`--seed`, `--anchor` et `--out` sont facultatifs). Tout est
fictif ; les noms de vraies marques sont écartés par un garde-fou.

- `packages/fixtures/generated/` : les fichiers de données à la racine (`hotels.json`,
  `bookings.json`, `reviews.json`, `breakfast.json`…), `documents/` (15 PDF), `delivery-notes/`,
  `photos/` et `audio/`.
- `packages/fixtures/generated/eval/` : la vérité terrain des évals (réponses attendues, pièges
  des avis, PDF piégé pour les attaques). **Aucun agent ni serveur ne doit la lire** : une règle
  ESLint n'autorise que `@hotelia/fixtures/catalog` dans les agents et les serveurs.
- Fichiers tiers (photos Pexels, voix macOS, police DejaVu) :
  [`packages/fixtures/LICENSES.md`](packages/fixtures/LICENSES.md).

### Ouvrir l'application

- Web : <http://localhost:3000>
- Comptes : `lea@hotelia.example` et `nadia@hotelia.example` (staff), `marc@hotelia.example` (gm),
  `sophie@hotelia.example` (owner), `admin@hotelia.example` (admin) ; mot de passe =
  `DEMO_PASSWORD` (défaut `hotelia-demo`)
- Documentation de l'API : <http://localhost:4000/docs> (JSON : `/docs/openapi.json`,
  désactivée par défaut en production)
- Mailpit : <http://localhost:8025>

Pour lancer les apps séparément : `pnpm --filter @hotelia/api dev` et
`pnpm --filter @hotelia/web dev`.

### Autres commandes

| Commande | Rôle |
|---|---|
| `pnpm llm:check` | appelle chaque rôle du profil courant (~7 appels réels) : modèle résolu, clé, capacités, latence, quota restant et sa source, chaînes de repli |
| `pnpm test` | tests unitaires et d'intégration (Vitest, fournisseur `fake`, aucun appel réseau) ; les tests d'intégration utilisent Postgres (bases `*_test` créées puis supprimées à chaque lancement) et, s'il tourne, Redis ; sans eux, ils sont ignorés en local |
| `pnpm --filter @hotelia/llm test:contract` | test de contrat contre les vrais fournisseurs (local seulement ; un fournisseur sans clé est ignoré) |
| `pnpm e2e` | tests Playwright du web, **en local seulement** : Postgres démarré, migré et seedé ; l'API et le web sont lancés s'ils ne tournent pas déjà (au premier lancement : `pnpm --filter @hotelia/web exec playwright install chromium`) |
| `pnpm lint && pnpm typecheck` | ESLint (dont les règles d'architecture) et TypeScript strict |
| `pnpm api:generate` | régénère l'OpenAPI et `packages/api-client` après un changement d'API |
| `pnpm db:generate` / `pnpm db:studio` | nouvelle migration après un changement de `packages/db/src/schema.ts` / explorer la base |
| `pnpm fixtures:generate` | régénère les données fictives dans `packages/fixtures/generated/` (options `--seed`, `--anchor`, `--out`) |
| `pnpm fixtures:audio` | régénère les 6 enregistrements vocaux avec la synthèse vocale de macOS (macOS seulement ; les fichiers sont déjà commités) |

## Changer de fournisseur de LLM

Le code demande un modèle par **rôle** (`getChatModel("agent")`, `getEmbeddings()`…) et ne
connaît aucun fournisseur. Changer de fournisseur se fait dans `.env` ou en ligne de commande :

```bash
LLM_PROFILE=free pnpm llm:check                        # défaut, gratuit
LLM_AGENT=groq:openai/gpt-oss-120b pnpm llm:check      # un seul rôle, format fournisseur:modèle
LLM_AGENT_FALLBACKS=google:gemini-3.8-flash,mistral:ministral-8b-latest pnpm llm:check
LLM_PROFILE=mixed pnpm llm:check                       # Claude sur Bedrock pour agent et vision (crédits AWS)
```

- `LLM_PROFILE` : `free` (défaut) · `local` (Ollama natif, hors ligne) · `mixed` · `bedrock`.
- `LLM_<RÔLE>` : `LLM_ROUTER`, `LLM_AGENT`, `LLM_VISION`, `LLM_JUDGE`, `LLM_EMBEDDING`,
  `LLM_RERANK`, `LLM_STT`.
- `LLM_RECORD_MODE` : `off` · `record` (enregistre les réponses réelles sur disque) ·
  `replay` (les rejoue sans réseau).
- Le profil `local` n'est pas encore utilisable de bout en bout : `rerank` et `stt` locaux
  sont prévus mais pas implémentés (erreur claire ; utiliser `LLM_RERANK=none` et
  `LLM_STT=groq:whisper-large-v3`).

Ajouter un fournisseur = un fichier dans `packages/llm/src/providers/` et une entrée dans le
registre (règle d'origine, remplacée par « Bedrock seul fournisseur » dans la constitution).

## Choix de sécurité

- **Refresh token avec rotation et détection de réutilisation** : chaque rafraîchissement
  consomme le jeton et en émet un nouveau. Un jeton déjà utilisé présenté de nouveau révoque
  toute la session (signe de vol), sauf s'il revient du même client dans les 10 secondes
  (deux onglets) : la requête est alors refusée sans révoquer la session.
- **Jetons stockés sous forme de HMAC-SHA256** (clé `JWT_REFRESH_SECRET`) : une fuite de la
  base seule ne donne aucun jeton utilisable. Mots de passe hachés avec argon2.
- **Cookie httpOnly sur le même domaine** : côté web, le refresh token est dans un cookie
  `httpOnly`, `SameSite=Lax`, `Secure` en production, limité au chemin `/api/auth`, servi via la
  réécriture `/api/*` de Next.js. Pas de CORS. Le mobile recevra ses jetons dans la réponse
  (`client: "mobile"`) pour `expo-secure-store`.
- **Corps JSON uniquement** (100 ko max) : aucun parseur de formulaire, donc un formulaire HTML
  d'un autre site ne peut pas poster de connexion (CSRF de connexion).
- **`X-Forwarded-For` ignoré par défaut** (`API_TRUST_PROXY=none`) : la réécriture de Next.js
  transmet tel quel l'en-tête envoyé par le navigateur, qui pourrait sinon falsifier son IP et
  contourner le limiteur. En ligne, la valeur sera le nombre exact de proxys de confiance ; toute
  autre valeur (dont `loopback`) est refusée au démarrage.
- **Limites de tentatives** sur `/auth/*`, par minute : 5 connexions par compte et par IP,
  30 connexions par IP, 30 rafraîchissements ou déconnexions par IP.
- **RBAC** : garde globale (toute route est protégée sauf `@Public()`), puis garde de rôles ;
  `/me` relit le rôle et l'hôtel en base plutôt que dans le jeton.
- **Aucun secret dans les apps clientes** : pas de clé de LLM dans le web (règle ESLint qui
  interdit `@hotelia/llm` côté client) ; les variables `NEXT_PUBLIC_*` sont publiques. Un seul
  `.env` à la racine, jamais commité.
- **En-têtes HTTP du web** : `frame-ancestors 'none'`, `X-Frame-Options: DENY`,
  `nosniff`, `Referrer-Policy`, `Permissions-Policy`. Une CSP complète des scripts arrive avec
  le déploiement (phase 15).
- **Chaîne d'approvisionnement** : pnpm refuse les versions publiées depuis moins de 24 h
  (`minimumReleaseAge: 1440`), scripts d'installation refusés par défaut (`allowBuilds`),
  actions GitHub épinglées par SHA de commit, ports Docker liés à `127.0.0.1`.

Garde-fous IA (détection d'injection, masquage PII, démo d'attaque) : **à venir** en phase 13.

## Tests et CI

| Où | Quoi | Clés d'API |
|---|---|---|
| CI (GitHub Actions, à chaque PR et sur `main`) | format, lint, typecheck, `pnpm test` (avec un service Postgres), contrat d'API à jour (`pnpm api:generate` puis `git diff --exit-code`), build du web | aucune : fournisseur `fake`, `LLM_RECORD_MODE=replay` |
| Local | tout ce qui précède + `pnpm e2e` (Playwright) | aucune |
| Local, à la demande | `pnpm llm:check`, `pnpm --filter @hotelia/llm test:contract` | clés du profil choisi |

Les tests de l'API couvrent la connexion, la rotation et la réutilisation des refresh tokens,
le RBAC par rôle, le limiteur de tentatives, la configuration et le document OpenAPI. Ceux de
`packages/llm` couvrent la configuration, la bascule après un 429, le limiteur de débit, le
rejeu et le contrat commun des fournisseurs (avec `fake`).

## Documentation

| Document | Contenu |
|---|---|
| [`DEMARRAGE.md`](DEMARRAGE.md) | guide d'installation pas à pas (français) : outils, clés gratuites, `.env` |
| [`docs/FONCTIONNALITES.md`](docs/FONCTIONNALITES.md) | les fonctionnalités vues par les utilisateurs |
| [`docs/SPEC.md`](docs/SPEC.md) | spécification produit et technique |
| [`.specify/memory/constitution.md`](.specify/memory/constitution.md) | constitution : principes, contraintes, méthode, décisions transverses |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | ordre des specs à écrire (Spec Kit) |
| [`docs/COUTS.md`](docs/COUTS.md) | crédits et coûts AWS, ce qui reste gratuit |
| `specs/` | une spec Spec Kit par fonctionnalité (spec, plan, recherche, contrats, tâches) |

Les documents de pilotage de `docs/` sont en français.

## Licence

Tous droits réservés. Projet vitrine personnel, sans licence open source à ce jour. Non
affilié à Accor ni à aucun groupe hôtelier ; toutes les données sont fictives.
