# Roadmap

Principe : à la fin de chaque phase, la démo fonctionne de bout en bout. Si tu manques de temps,
tu t'arrêtes à la fin d'une phase et tu as quand même quelque chose de présentable.
Tout le développement se fait sur le profil `free` (gratuit), et **chaque phase doit être
acceptée avec ce profil**. AWS (Bedrock, AgentCore, EventBridge) n'apparaît qu'en option, dans
la phase 4, si tu as des crédits. Les numéros entre crochets renvoient aux fonctionnalités de
`docs/FONCTIONNALITES.md`.

Légende : ⭐ indispensable · ➕ fortement recommandé · 🎁 bonus
À partir de la phase 5, chaque fonctionnalité marquée 📱 dans `docs/SPEC.md` (section
« Interfaces ») est livrée **sur le web et sur le mobile** dans la même phase.

## Phase 0 — Fondations + couche LLM multi-fournisseur ⭐
- [x] Monorepo pnpm + Turborepo, TS strict, ESLint, Prettier, Vitest
- [x] `docker-compose.yml` : Postgres, Qdrant, Redis, Mailpit ; profil optionnel
      `observability` (Langfuse auto-hébergé) ; par défaut, Langfuse Cloud (Hobby). Ollama
      tourne nativement sur le Mac, hors Docker (`OLLAMA_BASE_URL`)
- [x] `.env.example` → `.env`, validation Zod de la config au démarrage
- [x] `packages/llm` selon l'ADR 0001 :
  - [x] registre + fournisseurs `mistral`, `groq`, `google`, `openrouter`, `ollama`, `fake`
        (+ `bedrock`, qui ne doit rien exiger tant qu'il n'est pas sélectionné)
  - [x] `getChatModel(role)` / `getEmbeddings()` / `getReranker()` / `getTranscriber()`,
        profils `free` (défaut), `local`, `mixed`, `bedrock`
  - [x] vérification des capacités par rôle au démarrage, erreur claire si une clé manque
  - [x] limiteur de débit par fournisseur + compteur de quota
  - [x] retry + chaînes de fallback entre fournisseurs gratuits, tracing Langfuse tagué
  - [x] mode enregistrement / rejeu (`LLM_RECORD_MODE`)
  - [x] helper de sortie structurée Zod identique quel que soit le fournisseur
  - [x] test de contrat commun à tous les fournisseurs (appel simple, outil, sortie structurée, streaming)
  - [x] règle ESLint `no-restricted-imports` : SDK de fournisseurs interdits hors `packages/llm/src/providers`
- [x] `pnpm llm:check` : pour chaque rôle, fournisseur résolu, clé présente, appel test, quota restant
- [x] Drizzle ORM : schéma initial (utilisateurs, hôtels, rôles, jetons de rafraîchissement),
      migrations `drizzle-kit`, seed des comptes de démo
- [x] API NestJS : authentification JWT maison (access token court + refresh token, mots de
      passe hachés argon2), garde de rôles, 4 comptes de démo (staff, gm, owner, admin)
- [x] OpenAPI généré + `packages/api-client` typé (openapi-typescript + openapi-fetch)
- [x] Squelette web : Next.js + Tailwind + shadcn/ui + TanStack Query, écran de connexion
- [x] CI GitHub Actions : lint, typecheck, tests (fournisseur `fake`, aucun appel réseau)
**Acceptation** :
- `LLM_PROFILE=free pnpm llm:check` passe pour les 7 rôles ;
- un test simule un 429 et vérifie la bascule vers le fournisseur suivant ;
- changer `LLM_AGENT` dans `.env` change le modèle sans toucher au code (test) ;
- le projet démarre sans aucune variable AWS ;
- connexion web OK avec les 4 comptes, routes protégées par rôle (tests) ;
- les traces Langfuse montrent le bon fournisseur.

## Phase 1 — Données fictives ⭐
- [x] `packages/fixtures` : 3 marques fictives (éco, milieu de gamme, luxe), 12 hôtels dont
      4 voisins dans la même ville, 500 membres avec statuts et préférences, 300 avis, 40 tickets,
      stocks, 12 mois d'historique de petits-déjeuners et de gaspillage, météo simulée,
      disponibilités et réservations (dont des jours en surbooking)
- [x] ~15 PDF de standards et procédures fictifs
- [x] 3 fiches hôtel par source (5.1) avec incohérences injectées
- [x] Photos d'exemple libres de droits ou générées : 4 pannes (3.1), 6 chambres dont 3 non
      conformes (3.6), 4 bons de livraison dont 2 avec écarts (3.5)
- [x] 20 rapports vocaux d'exemple (textes + quelques enregistrements audio) pour 3.4
- [x] Statut des chambres, objets trouvés
**Acceptation** : `pnpm fixtures:generate` recrée tout de façon déterministe (seed).

## Phase 2 — Assistant procédures [1.1] ⭐
- [ ] Ingestion PDF → chunks → Qdrant (dense + sparse), collection nommée d'après le modèle d'embeddings
- [ ] `pnpm rag:reindex`
- [ ] Recherche hybride + reranking, filtres RBAC
- [ ] Chat web en streaming (SSE) avec citations cliquables, refus sans source
- [ ] Réponses dans la langue de la question (FR, EN, ES)
- [ ] 20 cas d'évals
**Acceptation** : 90 % des évals passent avec deux fournisseurs différents pour le rôle `agent`.

## Phase 3 — Avis clients + file de validation [2.2, 6.3] ⭐
- [ ] Agent avis : sujet, sentiment, réponse au ton de la marque
- [ ] File de validation unique (approuver / modifier / rejeter), historique, diff
- [ ] *Reporté de la phase 0* : les actions de validation revérifient en base le rôle et
      `disabledAt` de l'utilisateur (le jeton d'accès peut avoir jusqu'à 15 min)
**Acceptation** : aucune réponse n'est « publiée » sans clic du GM ; évals de ton par marque.

## Phase 4 — Serveur MCP + orchestrateur [5.2, 6.1] ⭐ (+ AgentCore en option)
- [ ] `apps/mcp-server` : outils `pms`, `loyalty`, `reviews`, `inventory`, `breakfast` (schémas Zod)
- [ ] Superviseur LangGraph qui route vers les agents
- [ ] Client « agent tiers » qui cherche un hôtel via MCP
- [ ] *Option, si crédits AWS* : déploiement sur Bedrock AgentCore (Runtime + Memory + Gateway)
      via CDK, profil `mixed`
**Acceptation** : orchestrateur et démo agent tiers OK en profil `free` ; si l'option AWS est
faite, la même conversation marche sur AgentCore (`mixed`) sans changement de code.

## Phase 5 — App mobile (Expo) + PWA ➕
- [ ] `apps/mobile` : Expo + Expo Router + NativeWind, TypeScript strict
- [ ] **Configuration monorepo Metro + pnpm en premier** (résolution des paquets du workspace,
      une seule copie de React), vérifiée avant tout écran
- [ ] URL de l'API résolue automatiquement, sans IP à saisir : 1) `EXPO_PUBLIC_API_URL` si
      définie ; 2) sinon, en développement, l'IP du PC déduite de l'adresse du serveur Expo
      (`Constants.expoConfig.hostUri`) ; écran « Diagnostic » qui affiche l'URL utilisée et teste
      `/health`
- [ ] Script `pnpm mobile:tunnel` pour les réseaux qui isolent les appareils (Wi-Fi d'entreprise) :
      Expo en mode `--tunnel` + tunnel Cloudflare gratuit vers l'API (`cloudflared tunnel --url
      http://localhost:4000`), l'URL publique obtenue étant injectée dans `EXPO_PUBLIC_API_URL`
- [ ] Connexion JWT, tokens dans `expo-secure-store`, rafraîchissement automatique
- [ ] Client d'API partagé (`packages/api-client`) + TanStack Query
- [ ] Écrans : assistant procédures en streaming (1.1), file de validation (6.3), avis (2.2)
- [ ] Notifications : locales dans l'app Expo (nouvelle proposition récupérée, briefing
      programmé) ; **Web Push sur la PWA** (le vrai push gratuit sur iPhone) ; push distant Expo +
      FCM derrière un drapeau, pour une development build Android optionnelle
- [ ] PWA du web : manifeste, installation, mode hors ligne minimal (page « hors connexion »)
- [ ] Tests : Jest + React Native Testing Library sur les écrans
**Acceptation** : sur un iPhone avec Expo Go, Léa pose une question et lit la réponse
en streaming avec ses sources ; Marc reçoit une notification (Web Push sur la PWA installée sur
l'iPhone, ou notification locale dans l'app) et approuve une réponse d'avis ;
la PWA s'installe depuis Safari (« Sur l'écran d'accueil ») ; l'app démarre aussi sur Android
(émulateur ou téléphone) sans code spécifique.

## Phase 6 — Gestion du surbooking + salle de contrôle des agents [2.3, 6.8] ➕
- [ ] Agent multi-étapes avec plan explicite (recherche, priorisation, compensation, messages)
- [ ] Politique de compensation configurable
- [ ] Plan soumis en une validation, modifiable ligne par ligne (web) ; notification + validation
      globale sur mobile
- [ ] 10 scénarios d'évals avec résultat attendu
- [ ] Salle de contrôle (web) : flux SSE des événements LangGraph, graphe animé (React Flow),
      chronologie, fournisseur / coût / cache / bascule par étape, lien Langfuse, mode rejeu
**Acceptation** : sur les jours en surbooking des fixtures, plan cohérent généré en < 60 s ;
aucun client à haut statut relogé quand une alternative existe ; l'exécution du surbooking
s'anime en direct dans la salle de contrôle, puis se rejoue à l'identique.

## Phase 7 — Formation + apprentissage des corrections [1.2, 6.3] ➕
- [ ] Génération de quiz et mises en situation depuis le RAG, notation avec grille et sources
- [ ] Réponses orales via `stt` (enregistrement `expo-audio` sur mobile, micro du navigateur sur web)
- [ ] Quiz sur mobile ; suivi de progression côté GM sur le web
- [ ] Mémoire des corrections du GM (préférences + exemples few-shot) dans Postgres, derrière
      une interface qui accepte AgentCore Memory en option
- [ ] Graphique du taux de modification dans le temps (Recharts)
**Acceptation** : après 10 corrections simulées, le taux de modification baisse sur un jeu de
test d'avis ; la notation des quiz est stable (même réponse → même note à ±1).

## Phase 8 — Briefing fidélité + agents proactifs [2.1, 6.2] 🎁
- [ ] `packages/events` : bus d'événements local (par défaut) + adaptateur EventBridge (option)
- [ ] Déclencheurs `schedule.daily`, `review.created`, `stock.belowThreshold`, `weather.forecast`, `occupancy.over100`
- [ ] Agent briefing + mots d'accueil ; Web Push sur la PWA + notification locale programmée
      dans l'app mobile
- [ ] *Reporté de la phase 0* : purge planifiée des jetons de rafraîchissement expirés ;
      limiteur LLM atomique dans Redis (vérification + incrément), partagé entre API et worker
- [ ] Dépôt d'un PDF par le directeur (web) → indexation en tâche de fond par le worker, connu
      en quelques minutes (1.1, reporté de la phase 2)
**Acceptation** : chaque déclencheur produit une proposition dans la file, jamais une action ;
pas de doublon ; la notification de 7 h arrive sur le téléphone.

## Phase 9 — Opérations [3.1, 3.2, 3.3, 3.4, 3.5, 3.6] 🎁 (3.4 ➕)
- [ ] Ticket depuis une photo (rôle `vision`), prise de vue avec `expo-image-picker` sur mobile
- [ ] Commandes de réapprovisionnement
- [ ] Prévision du petit-déjeuner (calcul en code) + explication LLM + suivi du gaspillage
- [ ] ➕ Rapport vocal mains libres (mobile) : `stt` → actions structurées → confirmation en un geste
- [ ] Contrôle de livraison : extraction `vision` + rapprochement en code + brouillon de réclamation
- [ ] Inspection de chambre : checklist issue du RAG, résultat par critère, « à vérifier » si incertain,
      conformité par étage (web)
**Acceptation** : la prévision bat une moyenne naïve sur l'historique fictif (erreur mesurée) ;
une photo prise sur le téléphone crée un ticket correctement classé ; 90 % des rapports vocaux
d'exemple produisent les bonnes actions ; tous les écarts des bons de livraison et toutes les
non-conformités des photos de chambre sont détectés.

## Phase 10 — Pilotage et données [4.1, 4.2, 4.3] 🎁
- [ ] Tableau de bord propriétaire (web, Recharts)
- [ ] Text-to-SQL : rôle Postgres lecture seule, vues filtrées par hôtel, validation de la requête, graphique
- [ ] 20 cas d'évals + tentatives d'accès à un autre hôtel
- [ ] Rapport hebdomadaire : worker planifié, chiffres en code, PDF (`@react-pdf/renderer`),
      e-mail SMTP (Mailpit en local), consultable web et mobile
**Acceptation** : 90 % de réponses exactes ; 0 fuite inter-hôtel ; le rapport du lundi arrive
dans Mailpit avec des chiffres identiques au tableau de bord.

## Phase 11 — Distribution agentique : audit + copilote dans les assistants IA [5.1, 5.3] ➕
- [ ] Audit : comparaison 3 sources, incohérences, diff de corrections, score sur 100 (web)
- [ ] ➕ Point d'accès MCP distant (HTTP streamable) + jetons d'accès personnels (création,
      portée, expiration, révocation dans l'app web), outils en lecture seule, `approvals.propose`,
      limiteur de débit, journal d'audit
- [ ] `docs/guides/claude-desktop.md` : configuration de Claude Desktop (offre gratuite comprise)
      avec le pont `mcp-remote` et l'en-tête `Authorization: Bearer <jeton>`, testée de bout en bout
**Acceptation** : toutes les incohérences injectées dans les fixtures sont détectées ; depuis
Claude Desktop, Marc liste ses avis négatifs de la semaine ; un jeton révoqué est refusé ; aucun
accès aux données d'un autre hôtel.

## Phase 12 — Interprète de réception [1.3] 🎁
- [ ] Écran mobile : bouton « parler » par interlocuteur, enregistrement `expo-audio`,
      transcription `stt`, traduction contextualisée, synthèse vocale `expo-speech`
- [ ] Version web avec l'API Web Speech du navigateur
- [ ] Glossaire de l'hôtel + accès au RAG
**Acceptation** : latence < 3 s par tour en profil `free` ; FR ↔ EN, ES, JA.

## Phase 13 — Socle avancé [6.4, 6.5, 6.6] ➕
- [ ] Routeur de complexité + cache sémantique, mesure des économies
- [ ] Garde-fous + Bedrock Guardrails en option, masquage PII
- [ ] Écran « Démo d'attaque » branché sur le catalogue d'attaques des évals
- [ ] `pnpm evals:smoke` bloquant en CI (ou rejeu), évals complètes en local, `pnpm evals:bench`
      sur `free`, `local` et `mixed` si disponible
- [ ] Écran admin « Modèles »
- [ ] *Reporté de la phase 0* : le masquage PII couvre aussi les traces Langfuse et les réponses
      enregistrées (`.llm-recordings/demo/`), pas seulement les entrées des LLM
**Acceptation** : économies affichées sur un jeu de 200 requêtes rejouées ; 100 % des attaques
du catalogue bloquées.

## Phase 14 — Expérience avancée : interface générative + hors ligne [6.9, 6.7] 🎁
- [ ] Catalogue `packages/shared/genui` (schémas Zod versionnés) + rendus web et mobile
- [ ] Les agents existants renvoient des composants là où c'est utile (ticket, approbation,
      mini-graphique, formulaire de commande, briefing, checklist de chambre)
- [ ] Repli en texte si composant inconnu ou props invalides (test)
- [ ] Mobile hors ligne : cache persistant TanStack Query, file de mutations avec clé
      d'idempotence, indicateur de synchronisation
**Acceptation** : un même composant s'affiche à l'identique (au style près) sur web et mobile ;
en mode avion, Nadia dicte un rapport vocal, il part au retour du réseau sans doublon.

## Phase 15 — Vitrine et mise en ligne ⭐
- [ ] README avec GIF (web et mobile), schéma d'architecture, ADR, benchmark des fournisseurs,
      coûts mesurés
- [ ] **Backend** sur une VM gratuite : `docker-compose.prod.yml` (API, worker, serveur MCP,
      Postgres, Qdrant, Redis) sur Oracle Cloud Always Free (**ARM64** : images multi-arch
      construites par GitHub Actions avec buildx) + **Caddy** en reverse proxy avec HTTPS automatique
      (nom de domaine gratuit type DuckDNS ou sous-domaine perso), sauvegarde quotidienne de
      Postgres, déploiement par GitHub Actions (SSH)
- [ ] **Web** sur Vercel (offre Hobby), variable `NEXT_PUBLIC_API_URL` vers la VM
- [ ] **Mobile** : publication par EAS Update (offre gratuite) → QR code / lien à ouvrir dans
      Expo Go sur iPhone ou Android ; APK Android via EAS Build ; à défaut, la PWA. *Option payante* :
      TestFlight (compte Apple Developer) pour une app iOS autonome
- [ ] Profil `free` en ligne (ou `mixed` si crédits AWS), limiteur de débit actif, comptes de démo
- [ ] *Reporté de la phase 0 (sécurité, revue de fin de phase)* :
  - IP réelle du client derrière Vercel et Caddy : en-tête d'IP signé par un secret partagé
    (posé par le web) ou limiteur de `/auth/*` dans Caddy ; tester les deux chemins (web via
    Vercel, mobile en direct) ; `API_TRUST_PROXY` seul ne convient pas aux deux
  - limite de connexion par compte toutes IP confondues, regroupement IPv6 par /64, compteurs
    du limiteur dans Redis
  - cookie `Secure` et `/docs` fermé sans dépendre de `NODE_ENV` (variables explicites
    exigées en production), API liée à l'interface voulue
  - `DEMO_PASSWORD` obligatoire et non par défaut en production ; compte admin de démo en
    lecture seule et plafond d'appels LLM par compte
  - CSP complète avec nonces pour les scripts
- [ ] Jeu de réponses enregistrées (`replay`) pour une démo garantie même sans réseau ni quota
- [ ] Mode « démo client » documenté : app mobile et web pointées sur la version en ligne,
      `LLM_RECORD_MODE=replay` activable depuis l'écran admin, partage de connexion de l'iPhone
      comme réseau de secours, vidéo de 3 minutes en dernier recours
- [ ] Vidéo de 3 minutes : RAG sur l'iPhone → rapport vocal → notification et avis validé →
      surbooking animé dans la salle de contrôle → bascule de fournisseur en direct →
      question à l'hôtel depuis Claude Desktop → démo d'attaque

> Ordre conseillé si le temps manque : 0 → 1 → 2 → 3 → 4 → 15, puis les ➕ : 5, 6, 7, 11, 13,
> le rapport vocal de la phase 9, puis le reste.
> Faire la phase 15 dès que les phases ⭐ sont finies (web seul s'il le faut) : une vitrine en
> ligne vaut mieux qu'une fonctionnalité de plus. La refaire à la fin.
