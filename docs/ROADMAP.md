# Roadmap

Depuis le 17 décembre 2026, Hotelia suit **Spec Kit** (constitution :
`.specify/memory/constitution.md`). Cette roadmap n'est plus un plan d'exécution : c'est la
**liste ordonnée des specs à écrire**. Chaque entrée devient, le moment venu, une spec complète
avec `/speckit-specify` (puis `clarify`, `plan`, `tasks`, `analyze`, `implement`) dans
`specs/NNN-<nom>/`. Les user stories, exigences et critères d'acceptation détaillés vivent dans
le `spec.md` de chaque spec ; les avancements dans son `tasks.md`.

Les numéros entre crochets renvoient à `docs/FONCTIONNALITES.md` et `docs/SPEC.md`. Les numéros
de spec (001, 002…) sont attribués par Spec Kit à la création : ceux ci-dessous sont l'ordre
prévu. Une fonctionnalité marquée 📱 dans `docs/SPEC.md` est livrée sur le web **et** sur le
mobile dans la même spec.

Légende : ⭐ indispensable · ➕ fortement recommandé · 🎁 bonus

## Déjà fait (avant Spec Kit)
- **Fondations** : monorepo pnpm + Turborepo, TypeScript strict, ESLint (règles d'architecture),
  Prettier, Vitest ; Docker Compose ; config validée par Zod ; `packages/llm` (rôles,
  vérification des capacités, limiteur de débit, enregistrement / rejeu, sortie structurée Zod) ;
  Drizzle ; API NestJS avec authentification JWT maison, garde de rôles, 5 comptes de démo ;
  OpenAPI et `packages/api-client` ; squelette web avec écran de connexion ; CI GitHub Actions.
- **Données fictives** : `packages/fixtures` (3 marques, 12 hôtels, membres, avis, tickets, stocks,
  historique des petits-déjeuners, ~15 PDF de procédures, fiches hôtel, photos, rapports vocaux),
  génération déterministe.
- **Assistant procédures [1.1], début** : texte des PDF page par page, découpage en passages,
  indexation Qdrant (dense + BM25 de Qdrant), `pnpm rag:reindex`.

Ces briques ont été construites pour l'ancienne cible (multi-fournisseur gratuit, une seule API).
La spec 001 les adapte : `packages/llm` réduit à Bedrock, l'API découpée en services,
embeddings refaits sur Bedrock.

## Specs à venir

### 001 — Socle microservices + assistant procédures [1.1] ⭐
- Squelettes des dix services (`services/<nom>`, NestJS, socle commun : config, JWT vérifié par
  JWKS, traces, santé), un schéma Postgres et un rôle par service, Kafka (KRaft) dans Docker
  Compose, `packages/events` (enveloppe Zod, outbox, consommateurs idempotents).
- Services rendus fonctionnels : `gateway` (BFF, OpenAPI unique, SSE), `identity` (extrait de
  l'API actuelle), `llm-gateway` (Bedrock, quotas, rejeu), `knowledge` (RAG).
- `packages/llm` : Bedrock seul (et le faux modèle des tests), rôles inchangés ; réindexation
  avec les embeddings Bedrock.
- Recherche hybride + reclassement Bedrock, filtres par marque et par rôle ; agent procédures
  (citations vérifiées en code, refus sans source, FR / EN / ES) ; page web « Savoir » en
  streaming avec citations cliquables ; 20 cas d'évals.
- Pistes d'acceptation : la bonne page dans les 5 premiers passages pour les 20 questions ;
  90 % des évals passent avec deux modèles Bedrock différents ; la CI passe sans identifiants
  AWS ; une question traverse `gateway` → `knowledge` → `llm-gateway` avec une seule trace.

### 002 — POC de déploiement AWS avec CDK ⭐
- À faire **juste après US1 de la spec 001** (connexion sur le nouveau socle), puis reprendre la
  spec 001 à US2. Décision du développeur du 2026-12-17 : valider tôt la chaîne de déploiement.
- CDK en TypeScript dans `infra/`, région `eu-central-1` : VPC sans passerelle NAT (sous-réseaux
  publics, groupes de sécurité), ECR (images ARM64), ECS Fargate ARM pour `gateway`, `identity`,
  un service squelette et le web Next.js, ALB unique (`/api/*` → `gateway`, le reste → web), RDS
  for PostgreSQL (petite instance, schémas et rôles par service), Kafka KRaft en conteneur
  Fargate, Secrets Manager (clé JWT, secrets, mots de passe des rôles), journaux CloudWatch,
  alerte de budget. `cdk deploy` et `cdk destroy` lancés par le développeur.
- Écarts assumés et justifiés dans le plan : Kafka en conteneur au lieu de MSK, web en conteneur
  au lieu d'Amplify (les cibles de la constitution arrivent en spec 005) ; pas de Bedrock ni
  d'AgentCore dans ce POC.
- Pistes d'acceptation : les 5 comptes de démo se connectent sur l'URL de l'ALB ; chaque service
  répond à `/health` ; `cdk destroy` ne laisse aucune ressource facturée ; coût d'une journée
  mesuré et noté dans `docs/COUTS.md` ; le compte reste sur le free plan si ses services le
  permettent.

### 003 — Avis clients + file de validation [2.2, 6.3] ⭐
- Agent avis (sujet, sentiment, réponse au ton de la marque) dans `guests` ; service `approvals`
  (approuver / modifier / rejeter, historique, diff), alimenté par événements.
- Les actions validées revérifient en base le rôle et `disabledAt` de l'utilisateur.
- Pistes d'acceptation : aucune réponse « publiée » sans clic du GM ; évals de ton par marque.

### 004 — Outils MCP + orchestrateur + agent tiers [5.2, 6.1] ⭐
- Service `distribution` : outils `pms`, `loyalty`, `reviews`, `inventory`, `breakfast` (schémas
  Zod) ; superviseur LangGraph dans `orchestrator` ; client « agent tiers » (`apps/third-party-agent`).
- Pistes d'acceptation : la même conversation marche en local (process Node) et, une fois
  déployée, via AgentCore Runtime et Gateway, sans changement de code.

### 005 — Déploiement AWS de la démo ⭐
- Prolonge le POC de la spec 002 : CDK dans `infra/` (`eu-central-1`) : ECS Fargate ARM, ECR, MSK, RDS, ALB devant la `gateway`,
  AgentCore (Runtime, Gateway, Identity, Memory, Observability), Amplify Hosting, Route 53, SES,
  CloudWatch ; secrets dans Secrets Manager ; alerte de budget ; `cdk deploy` / `cdk destroy`
  lancés par le développeur.
- Hébergement de Qdrant tranché dans le `research.md` de cette spec.
- Sécurité reportée des débuts du projet : IP réelle du client derrière l'ALB, limite de
  connexion par compte, cookie `Secure` et `/docs` fermé par variables explicites,
  `DEMO_PASSWORD` obligatoire, compte admin de démo en lecture seule, plafond d'appels LLM par
  compte, CSP avec nonces.
- Pistes d'acceptation : la démo s'allume et s'éteint en une commande chacune ; coût d'une
  journée de démo mesuré et noté dans `docs/COUTS.md`.

### 006 — App mobile (Expo) + PWA ➕
- `apps/mobile` (Expo, Expo Router, NativeWind) ; configuration Metro + pnpm vérifiée avant tout
  écran ; URL de l'API sans IP en dur (`EXPO_PUBLIC_API_URL`, puis hôte de Metro) avec écran
  « Diagnostic » ; `pnpm mobile:tunnel` pour les Wi-Fi d'entreprise.
- Connexion JWT (`expo-secure-store`), client d'API partagé, écrans 1.1, 6.3 et 2.2 ;
  notifications locales dans Expo Go, Web Push par la PWA ; tests Jest + RNTL.
- Pistes d'acceptation : sur iPhone avec Expo Go, Léa lit une réponse en streaming avec ses
  sources ; Marc reçoit une notification et approuve une réponse d'avis ; la PWA s'installe
  depuis Safari ; l'app démarre aussi sur Android.

### 007 — Surbooking + salle de contrôle des agents [2.3, 6.8] ➕
- Agent multi-étapes à plan explicite, politique de compensation configurable, plan soumis en
  une validation (modifiable ligne par ligne sur le web) ; 10 scénarios d'évals.
- Salle de contrôle : flux SSE des événements LangGraph, graphe animé (React Flow), chronologie,
  modèle / coût / cache / bascule par étape, lien vers la trace, mode rejeu.
- Pistes d'acceptation : plan cohérent en < 60 s ; aucun client à haut statut relogé quand une
  alternative existe ; l'exécution s'anime en direct puis se rejoue à l'identique.

### 008 — Formation + apprentissage des corrections [1.2, 6.3] ➕
- Quiz et mises en situation depuis le RAG, notation avec grille et sources, réponses orales
  (`stt`, Amazon Transcribe) ; quiz sur mobile, suivi côté GM sur le web.
- Mémoire des corrections du GM (AgentCore Memory une fois déployé, Postgres en local) ;
  graphique du taux de modification.
- Pistes d'acceptation : après 10 corrections simulées, le taux de modification baisse ;
  notation stable (même réponse → même note à ±1).

### 009 — Briefing fidélité + agents proactifs [2.1, 6.2] 🎁
- Déclencheurs `schedule.daily`, `review.created`, `stock.belowThreshold`, `weather.forecast`,
  `occupancy.over100` (Kafka + planificateur de l'`orchestrator`) ; agent briefing et mots
  d'accueil ; Web Push et notification locale programmée.
- Purge planifiée des jetons de rafraîchissement expirés ; dépôt d'un PDF par le directeur →
  indexation en tâche de fond (1.1).
- Pistes d'acceptation : chaque déclencheur produit une proposition, jamais une action ; pas de
  doublon ; la notification de 7 h arrive sur le téléphone.

### 010 — Opérations [3.1, 3.2, 3.3, 3.4, 3.5, 3.6] 🎁 (3.4 ➕)
- Ticket depuis une photo, commandes de réapprovisionnement, prévision du petit-déjeuner (calcul
  en code) + explication, rapport vocal mains libres, contrôle de livraison, inspection de chambre.
- Pistes d'acceptation : la prévision bat une moyenne naïve ; 90 % des rapports vocaux d'exemple
  produisent les bonnes actions ; tous les écarts et non-conformités injectés sont détectés.

### 011 — Pilotage et données [4.1, 4.2, 4.3] 🎁
- Tableau de bord propriétaire ; text-to-SQL en lecture seule (service `insights`, modèle de
  lecture alimenté par événements) ; rapport hebdomadaire PDF envoyé par SES (Mailpit en local).
- Pistes d'acceptation : 90 % de réponses exactes ; 0 fuite inter-hôtel ; chiffres du rapport
  identiques au tableau de bord.

### 012 — Audit + copilote dans les assistants IA [5.1, 5.3] ➕
- Audit des fiches (3 sources, incohérences, diff, score) ; accès MCP distant en lecture seule
  (AgentCore Gateway + Identity en ligne), jetons personnels, journal d'audit ; guide
  `docs/guides/claude-desktop.md`.
- Pistes d'acceptation : toutes les incohérences injectées détectées ; Marc liste ses avis
  négatifs depuis Claude Desktop ; un jeton révoqué est refusé.

### 013 — Interprète de réception [1.3] 🎁
- Écran mobile tour par tour (`expo-audio`, Amazon Transcribe, traduction, `expo-speech`),
  version web (Web Speech), glossaire et accès au RAG.
- Pistes d'acceptation : latence < 3 s par tour ; FR ↔ EN, ES, JA.

### 014 — Socle IA avancé [6.4, 6.5, 6.6] ➕
- Routeur de complexité + cache sémantique avec mesure du coût évité ; garde-fous maison +
  Bedrock Guardrails, masquage PII (y compris traces et réponses enregistrées) ; écran « Démo
  d'attaque » ; `pnpm evals:bench` sur plusieurs modèles Bedrock ; écran « Modèles ».
- Pistes d'acceptation : coût évité affiché sur 200 requêtes rejouées ; 100 % des attaques du
  catalogue bloquées.

### 015 — Interface générative + hors ligne [6.9, 6.7] 🎁
- Catalogue `packages/shared/genui` et rendus web / mobile, repli en texte ; mobile hors ligne
  (cache persistant, file de mutations idempotente, indicateur de synchronisation).
- Pistes d'acceptation : même composant sur web et mobile ; en mode avion, Nadia dicte un
  rapport vocal qui part au retour du réseau sans doublon.

### 016 — Vitrine ⭐
- README bilingue avec GIF, schéma d'architecture, constitution et choix techniques, benchmark
  des modèles Bedrock, coûts mesurés ; publication mobile par EAS Update et APK ; jeu de réponses
  enregistrées pour une démo garantie ; mode « démo client » documenté ; vidéo de 3 minutes.

> Ordre conseillé si le temps manque : 001 (jusqu'à US1) → 002 (POC AWS) → fin de 001 → 003 → 004
> → 005 → 016, puis les ➕ (006, 007, 008, 012, 014, le rapport vocal de 010), puis le reste.
