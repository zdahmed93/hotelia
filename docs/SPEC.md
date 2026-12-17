# Spécification produit — Hotelia

Les scénarios utilisateurs détaillés sont dans `docs/FONCTIONNALITES.md`. Ce document fixe le
périmètre et les exigences techniques par fonctionnalité ; c'est la source d'entrée de
`/speckit-specify`, chaque fonctionnalité recevant ensuite sa spec détaillée dans `specs/NNN-…/`.
Les identifiants (1.1, 2.3…) sont communs à ces documents, à la roadmap et aux specs. Les règles
transverses sont dans la constitution (`.specify/memory/constitution.md`).

## Vision
Un copilote IA pour les équipes des hôtels d'un grand groupe hôtelier multi-marques. Le côté
client (assistant voyageur, app dans ChatGPT) existe déjà chez ce type d'acteur ; ce projet cible
les **équipes en hôtel, les directeurs (GM) et les propriétaires/franchisés**, avec un objectif
de gain de temps, de qualité de service et de réduction des coûts.

## Personas et rôles (RBAC)
| Rôle | Accès |
|---|---|
| `staff` | 1.1, 1.2 (en tant qu'apprenant), 1.3, 3.1 (création de tickets), 3.4, 3.6 |
| `gm` | tout pour son hôtel ; seul à pouvoir valider une action ; suivi de la formation |
| `owner` | 4.1 et 4.3 sur son portefeuille, 4.2 en lecture, aucune validation d'action |
| `admin` | écran « Modèles », démo d'attaque, salle de contrôle (6.8, aussi visible par `gm`) |

## Interfaces : web et mobile
Deux applications clientes, un seul point d'entrée (le service `gateway`) et un seul contrat
d'API (`packages/api-client`, généré depuis l'OpenAPI de la `gateway`).

| Fonctionnalité | Web (Next.js + PWA) | Mobile (Expo, iPhone et Android) |
|---|---|---|
| 1.1 Assistant procédures | ✅ | 📱 ✅ |
| 1.2 Formation | suivi de progression (GM) | 📱 quiz, réponses écrites ou orales |
| 1.3 Interprète | ✅ (API Web Speech) | 📱 ✅ (`expo-audio` + `expo-speech`) |
| 2.1 Briefing fidélité | ✅ + Web Push (PWA) | 📱 notification locale à 7 h + carte du briefing |
| 2.2 Réponses aux avis | ✅ | 📱 relecture et validation |
| 2.3 Surbooking | ✅ plan détaillé, modifiable ligne par ligne | 📱 alerte + validation globale du plan |
| 3.1 Pannes en photo | envoi de fichier | 📱 appareil photo |
| 3.2 Stocks | ✅ | 📱 validation des commandes |
| 3.3 Anti-gaspillage | ✅ | 📱 recommandation du jour (lecture) |
| 3.4 Rapport vocal | historique | 📱 ✅ (voix) |
| 3.5 Contrôle de livraison | historique, réclamations | 📱 ✅ (appareil photo) |
| 3.6 Inspection de chambre | conformité par étage | 📱 ✅ (appareil photo) |
| 4.1 Tableau de bord | ✅ | — |
| 4.2 Text-to-SQL | ✅ | — |
| 4.3 Rapport hebdomadaire | ✅ (+ e-mail PDF) | 📱 lecture |
| 5.1 Audit · 5.2 Agent tiers | ✅ | — |
| 5.3 Copilote dans Claude ou ChatGPT | gestion des jetons d'accès | — (dans l'assistant IA) |
| 6.3 File de validation | ✅ | 📱 ✅ (approuver en un geste) |
| 6.7 Mode hors ligne | — | 📱 ✅ |
| 6.8 Salle de contrôle | ✅ | — |
| 6.9 Interface générative | ✅ | 📱 ✅ |
| Écrans admin (Modèles, Démo d'attaque) | ✅ | — |

📱 = livré sur le mobile dans la même spec que sur le web.

**PWA** : manifeste, installation depuis le navigateur (sur iPhone : Safari → « Sur l'écran
d'accueil », nécessaire pour recevoir le Web Push), Web Push pour le briefing et la file de
validation, page « hors connexion ». Le mobile natif reste l'expérience terrain principale.

**Authentification** (identique web et mobile) : JWT émis par le service `identity` (NestJS,
clés publiées en JWKS et vérifiées par les autres services) — access token 15 min,
refresh token 7 jours avec rotation et révocation en base, argon2, garde de rôles ; web : refresh
token en cookie httpOnly ; mobile : `expo-secure-store`. Comptes de démo : staff (Léa et
Nadia), gm, owner, admin.

**Notifications** (contrainte vérifiée : Expo Go ne reçoit plus de push distant depuis le
SDK 53, et le push natif iOS exige un compte Apple Developer payant) :
- **PWA (web, iPhone et Android)** : Web Push avec clés VAPID — c'est le canal de push réel et
  gratuit sur iPhone (iOS 16.4+, PWA ajoutée à l'écran d'accueil) ;
- **app Expo dans Expo Go** : notifications locales (briefing programmé à 7 h, alertes quand
  l'app récupère de nouvelles propositions à l'ouverture ou au retour au premier plan) ;
- **option Android** : development build EAS (offre gratuite) + Firebase Cloud Messaging
  (gratuit) pour le push distant via Expo Push ; aucune fonctionnalité n'en dépend.
Un module `notifications` côté serveur gère les abonnements (Web Push, jetons Expo) par utilisateur ;
toute notification renvoie vers un
élément de la file de validation.

**Architecture** : microservices NestJS (`services/<nom>`) avec un schéma Postgres par service,
HTTP entre services et événements Kafka (outbox, consommateurs idempotents) ; IA par Amazon
Bedrock uniquement, agents hébergés par Bedrock AgentCore une fois déployés. Détail et
justification : constitution, principes III et IV.

**Hébergement de la démo** (AWS, `eu-central-1`, CDK) : services sur ECS Fargate (ARM), Amazon
MSK, RDS for PostgreSQL, AgentCore (Runtime, Gateway, Identity, Memory, Observability), web sur
Amplify Hosting, Route 53, SES, CloudWatch ; allumé pour une démo puis détruit (coûts :
`docs/COUTS.md`). Mobile partagé par EAS Update (QR code à ouvrir dans Expo Go, iPhone et
Android) et en APK Android (EAS Build) ; la PWA reste la solution de secours sur n'importe quel
téléphone.

## Pôle 1 — Savoir et langues
**1.1 Assistant procédures (RAG)**
- Q/R sur les standards de marque et procédures (PDF fictifs générés), streaming SSE.
- Recherche hybride Qdrant (vecteurs denses du rôle `embedding` sur Bedrock + BM25 de Qdrant)
  + reclassement (rôle `rerank` : Rerank de Bedrock) ; filtrage par marque et par rôle.
- Citations obligatoires (document + page, lien cliquable) ; refus explicite sans source.
- Ingestion automatique d'un PDF déposé. FR / EN / ES.

**1.2 Formation des nouveaux employés**
- Génération de quiz (QCM) et de mises en situation à partir des chunks du RAG, par thème et
  niveau ; sortie structurée Zod (énoncé, grille de notation, sources).
- Réponse écrite ou orale (transcription via le rôle `stt`) ; notation par LLM selon la grille,
  feedback avec sources.
- Parcours par employé, progression et points faibles visibles par le GM.

**1.3 Interprète de réception**
- Conversation bilingue en tour par tour : transcription (`stt`, Amazon Transcribe), traduction
  (`agent` ou `router` selon latence), synthèse vocale (API Web Speech du navigateur).
- Glossaire de l'hôtel et accès au RAG 1.1 pour les informations pratiques.
- Latence cible < 3 s par tour. Aucune conversation conservée par défaut (RGPD).

## Pôle 2 — Clients et fidélité
**2.1 Briefing fidélité du matin**
- Agent planifié (6.2) qui produit un briefing structuré : arrivées par statut, clients à soigner,
  préférences, offres partenaires ; mots d'accueil personnalisés (validation 6.3) ; Web Push (PWA) et notification locale sur l'app mobile.

**2.2 Réponses aux avis**
- Détection du sujet et du sentiment, réponse au ton de la marque, validation 6.3.

**2.3 Gestion du surbooking**
- Agent LangGraph multi-étapes avec plan explicite : disponibilités des hôtels voisins (outil MCP
  `pms.searchAvailability`), priorisation par statut de fidélité et contraintes (durée, nombre de
  personnes), calcul de compensation selon une politique configurable, rédaction des messages.
- Le plan complet (qui, où, compensation, messages) est soumis en une seule validation 6.3,
  modifiable ligne par ligne. Rien n'est réservé avant validation.
- Évals : scénarios de surbooking avec résultat attendu (aucun client Diamond relogé si une
  alternative existe, budget de compensation respecté…).

## Pôle 3 — Opérations
**3.1 Pannes en photo** : rôle `vision`, ticket structuré (catégorie, priorité, chambre).
**3.2 Stocks et commandes** : alerte de seuil → commande préparée → validation 6.3.
**3.3 Anti-gaspillage du petit-déjeuner**
- Prévision par article à J+1 (modèle statistique simple : moyenne pondérée par segment de
  clientèle, jour de la semaine, taux de petit-déjeuner inclus), calculée en code, pas par le LLM.
- Le LLM rédige seulement l'explication de la recommandation.
- Suivi du gaspillage déclaré vs prévu, en kg et en euros (données fictives).

**3.4 Rapport vocal mains libres**
- Enregistrement (`expo-audio`) → `stt` → agent `operations/voice-report` qui extrait une liste
  d'actions structurées (Zod) : `rooms.setStatus`, `tickets.create`, `lostFound.create` (outils MCP).
- Les actions sont proposées à l'auteure du rapport, qui les confirme d'un geste (sa confirmation
  vaut validation humaine pour ces actions de son périmètre) ; rien n'est exécuté avant.
- Multilingue (FR, EN, ES, PT : personnel souvent multilingue) ; numéro de chambre ambigu ou
  inconnu → question de clarification.
- Évals : 20 rapports transcrits avec actions attendues, dont bruit et formulations floues.

**3.5 Contrôle de livraison par photo**
- Rôle `vision` → extraction structurée des lignes du bon (produit, quantité, prix unitaire).
- Rapprochement avec la commande validée (3.2) **en code** : écarts de quantité, de prix,
  produits absents ou en trop ; tolérances configurables.
- Brouillon de réclamation fournisseur → file de validation.
- Le texte lu sur le document est une donnée, jamais une instruction (garde-fous 6.5).

**3.6 Inspection de chambre par photo**
- Checklist de la marque extraite des normes (RAG 1.1), versionnée.
- Rôle `vision` → résultat structuré par critère (conforme / non conforme / incertain + raison).
  Score calculé en code ; critère incertain → « à vérifier par un humain », jamais compté
  conforme.
- Taux de conformité par étage et par employé (vue GM, web).
- Photos de démo fournies par les fixtures.

## Pôle 4 — Pilotage et données
**4.1 Tableau de bord propriétaire** : heures gagnées estimées, avis traités et délai de réponse,
gaspillage évité, taux d'acceptation des propositions IA, coût LLM par hôtel (traces CloudWatch).
**4.2 « Pose une question à tes données » (text-to-SQL)**
- Schéma documenté exposé au LLM ; génération SQL, puis exécution avec un **rôle Postgres en
  lecture seule**, des **vues filtrées par hôtel** (row-level security) et un timeout.
- Validation de la requête avant exécution (une seule instruction `SELECT`, tables autorisées).
- Résultat en tableau + graphique, SQL visible, question de clarification si ambiguïté.
- Évals : 20 questions avec résultat attendu, et tentatives d'accès aux données d'un autre hôtel.

**4.3 Rapport hebdomadaire du propriétaire**
- Planifié par le planificateur de l'`orchestrator` (`REPORT_CRON`, lundi 8 h) ; chiffres calculés en code
  (`packages/analytics`) ; le LLM rédige faits marquants et 3 recommandations à partir de ces
  chiffres uniquement.
- PDF généré avec `@react-pdf/renderer` (`packages/reports`), stocké et consultable dans l'app.
- Envoi par SMTP configurable : Mailpit en local, Amazon SES en ligne. Le rapport reste
  toujours consultable dans l'app, même sans e-mail.

## Pôle 5 — Distribution agentique
**5.1 Audit « lisible par l'IA »** : comparaison de 3 sources simulées, incohérences, diff de
corrections, score sur 100.
**5.2 Agent IA tiers** : client MCP indépendant qui cherche un hôtel et prépare une réservation
via les outils MCP du projet (exposés par AgentCore Gateway une fois déployé).

**5.3 Copilote dans Claude ou ChatGPT**
- Les outils MCP sont exposés à distance (transport HTTP « streamable ») : en local par le
  service `distribution`, en ligne par AgentCore Gateway (Identity pour l'authentification).
- Authentification par **jeton d'accès personnel** créé dans l'app web (portée, hôtel, date
  d'expiration, révocable) ; OAuth est la voie de production, documentée dans le
  `research.md` de la spec 5.3 mais hors périmètre de la démo.
- Outils exposés limités et en lecture seule : `reviews.search`, `arrivals.list`, `kpi.get`,
  `procedures.ask` ; une action demandée passe par `approvals.propose` → file de validation.
- Limiteur de débit, journal d'audit de chaque appel, mêmes garde-fous que l'app (6.5).
- Démo avec **Claude Desktop, offre gratuite comprise** : l'offre gratuite n'accepte que des
  serveurs MCP locaux (stdio) ; on passe donc par le pont `mcp-remote` déclaré dans
  `claude_desktop_config.json`, qui transmet l'en-tête `Authorization: Bearer <jeton>` au point
  d'accès HTTP (local ou sur AWS). Les connecteurs personnalisés distants de claude.ai
  passent par le cloud d'Anthropic et demandent une URL publique avec OAuth ou sans
  authentification : non utilisés pour la démo.
- Le guide `docs/guides/claude-desktop.md` (écrit avec la spec 5.3) donne la configuration exacte.

## Pôle 6 — Socle IA
**6.1 Orchestrateur** : superviseur LangGraph qui route vers les agents (service
`orchestrator`, hébergé par AgentCore Runtime une fois déployé).
**6.2 Agents proactifs**
- Événements sur Kafka (`packages/events` : enveloppe Zod, outbox, consommateurs idempotents) ;
  planificateur de l'`orchestrator` (table Postgres → événement à l'échéance). Local : Kafka
  KRaft dans Docker Compose ; en ligne : Amazon MSK.
- Événements : `review.created`, `stock.belowThreshold`, `weather.forecast`, `occupancy.over100`,
  `schedule.daily`. Chaque déclencheur produit une proposition dans la file 6.3, jamais une action.
- Anti-bruit : déduplication et plafond de propositions par jour.
**6.3 File de validation et apprentissage des corrections**
- File unique (approuver / modifier / rejeter), historique, auteur, diff.
- Chaque modification produit un « retour » stocké en mémoire long terme (AgentCore Memory une
  fois déployé, Postgres en local) : préférences du GM extraites par LLM et exemples réutilisés
  en few-shot.
- Indicateur : taux de modification et taux d'acceptation par agent, dans le temps.
**6.4 Routage des modèles, quotas et cache** (constitution, principes IV et X)
- Bedrock seul fournisseur ; modèle choisi par rôle dans la config, bascule vers un autre
  modèle Bedrock en cas d'erreur ou de limitation, limiteur de débit et quotas centralisés
  dans le service `llm-gateway`, mode enregistrement / rejeu.
- Routeur de complexité : classification rapide de la demande → modèle léger ou modèle capable.
- Cache sémantique : embeddings de la question + seuil de similarité, invalidé quand les
  documents sources changent ; jamais de cache sur les données personnelles.
- Écran « Modèles » : rôles, modèles, quotas, bascules, benchmark, coût réel et coût évité
  par le routage et le cache.
**6.5 Sécurité et démo d'attaque**
- Garde-fous : détection d'injection par règles et masquage PII en code, plus Bedrock
  Guardrails ; RBAC strict.
- Écran « Démo d'attaque » : rejoue un catalogue d'attaques (avis, PDF, réponse MCP, text-to-SQL)
  et affiche bloqué / passé avec la raison ; les mêmes cas tournent dans les évals.
**6.6 Qualité et observabilité** : évals par fonctionnalité, LLM-as-judge d'un autre modèle
Bedrock, traces OpenTelemetry propagées entre services et à travers Kafka, dans CloudWatch et
AgentCore Observability, taguées (modèle, rôle, fonctionnalité, hôtel, coût).

**6.7 Mode hors ligne (mobile)**
- Cache persistant de TanStack Query (AsyncStorage ou `expo-sqlite`) : procédures consultées,
  données du jour, file de validation.
- File de mutations hors ligne avec clé d'idempotence ; rejouée au retour du réseau ; le serveur
  fait foi en cas de conflit (message clair à l'utilisateur).
- Indicateur visible : hors connexion, N actions en attente, dernière synchronisation.
- L'IA elle-même n'est pas disponible hors ligne (pas de modèle sur le téléphone avec Expo Go) :
  l'app le dit et propose les réponses déjà en cache.

**6.8 Salle de contrôle des agents**
- La `gateway` diffuse en SSE les événements des exécutions LangGraph (`streamEvents`) : nœud
  démarré ou terminé, appel d'outil MCP, rôle, modèle, latence, tokens, coût, cache
  hit / miss, bascule de modèle, proposition créée.
- Vue graphe animée (React Flow / `@xyflow/react`) + chronologie ; filtre par hôtel et par
  fonctionnalité ; lien vers la trace dans CloudWatch.
- Mode rejeu d'une exécution enregistrée, pour une démo identique à chaque fois.
- Aucune donnée personnelle affichée en clair (masquage 6.5).

**6.9 Interface générative**
- Catalogue de composants dans `packages/shared/genui` : `ticketCard`, `approvalCard`,
  `miniChart`, `orderForm`, `guestList`, `roomChecklist`, `briefingCard`… chacun décrit par un
  schéma Zod (props) et une version.
- L'agent renvoie des blocs `{ component, props }` (sortie structurée) ; validation Zod côté
  serveur ; composant inconnu ou props invalides → repli en texte.
- Deux rendus : `apps/web/src/genui` (React + shadcn/ui) et `apps/mobile/src/genui`
  (React Native + NativeWind).
- Les boutons des composants appellent l'API (et donc la file de validation) ; aucun code
  d'interface n'est généré par l'IA, aucun HTML injecté.

## Hors périmètre
Paiement réel, vraie réservation, intégration à un vrai PMS, données réelles, SSO d'entreprise,
appels vocaux téléphoniques (l'interprète fonctionne dans l'app), publication sur les stores,
app iOS autonome hors Expo Go (TestFlight / App Store : compte Apple Developer payant).
