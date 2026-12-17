# Constitution d'Hotelia

Hotelia (hôtel + IA) est un projet vitrine personnel : des agents IA pour les équipes d'hôtel,
les directeurs et les propriétaires d'un grand groupe hôtelier fictif, sur le web (Next.js, PWA)
et sur mobile (Expo). Concept non affilié à un groupe hôtelier réel. Cette constitution fixe les règles que toute
spec, tout plan et tout code doivent respecter.

## Principes fondamentaux

### I. Données 100 % fictives
- Toutes les données (hôtels, clients, avis, procédures, photos, audio) sont générées par
  `packages/fixtures`. Aucune donnée réelle d'un groupe hôtelier, aucun nom de groupe ou de
  marque réel dans les documents, aucun logo, aucune charte graphique réelle.
- Les noms générés passent par le filtre des marques réelles (`brand-guard`).

Justification : le projet est public à terme ; il ne doit exposer ni données personnelles ni
propriété d'un tiers.

### II. Contrats typés à chaque frontière
- TypeScript `strict` partout ; un `any` doit être justifié par un commentaire.
- Zod valide chaque frontière : entrées d'API, appels entre services, événements Kafka,
  sorties d'outils, sorties structurées des modèles. Les schémas partagés vivent dans
  `packages/shared`.
- Le web et le mobile n'ont qu'un contrat : l'OpenAPI 3.1 publié par la `gateway`, généré depuis
  les schémas Zod, d'où est généré `packages/api-client`. Aucun `fetch` écrit à la main vers l'API.
- Les fichiers générés (`pnpm-lock.yaml`, migrations, client d'API, `fixtures/generated/`) ne
  s'éditent jamais à la main : on relance leur commande.

Justification : avec dix services, un contrat non validé est une panne silencieuse.

### III. Microservices à frontières strictes
- Le backend est découpé en services NestJS indépendants sous `services/<nom>` : `gateway`
  (BFF), `identity`, `llm-gateway`, `knowledge`, `guests`, `operations`, `insights`,
  `distribution`, `approvals`, `orchestrator`. Un nouveau service se justifie dans le
  `research.md` de la spec qui le crée.
- Chaque service possède ses données : un schéma Postgres et un rôle Postgres par service.
  Un service ne lit ni n'écrit jamais les tables d'un autre ; il passe par son API ou ses
  événements.
- Communication : HTTP synchrone pour les lectures et les commandes qui attendent une réponse ;
  événements Kafka pour tout le reste.
- Événements : enveloppe commune validée par Zod (`id`, `type`, `version`, `hotelId`,
  `occurredAt`, `traceparent`, `payload`), publiés par une table outbox dans la même
  transaction que la donnée ; consommateurs idempotents (un événement déjà traité est ignoré).
- Les tâches planifiées passent par le planificateur de l'`orchestrator` (table Postgres, puis
  événement Kafka à l'échéance).
- Les services partagent des contrats (`packages/shared`) et un socle technique (config,
  authentification, traces, santé), jamais de code métier.
- Injection NestJS : `@Inject(...)` explicite partout (esbuild n'émet pas les métadonnées).

Justification : décision du développeur du 2026-12-17 pour démontrer une architecture
microservices réaliste ; l'outbox et l'idempotence évitent les événements perdus ou doublés.

### IV. IA 100 % AWS, demandée par rôle
- Amazon Bedrock est le seul fournisseur de modèles. La transcription (rôle `stt`) passe par
  Amazon Transcribe.
- Le code applicatif demande un modèle par rôle (`router`, `agent`, `vision`, `judge`,
  `embedding`, `rerank`, `stt`) via `packages/llm` (`getChatModel(role)`, `getEmbeddings()`,
  `getReranker()`, `getTranscriber()`). Seul `packages/llm/src/providers/` importe les SDK d'AWS
  ou de LangChain pour Bedrock. Changer de modèle = changer la config, jamais le code.
- Au démarrage, chaque rôle vérifie les capacités du modèle choisi (outils, vision, sortie
  structurée…) et échoue avec un message clair sinon.
- Les quotas et le débit vers Bedrock sont gérés en un seul endroit : le service `llm-gateway`.
- Les prompts sont des fichiers versionnés dans `packages/agents/src/prompts/`, jamais des
  chaînes inline, sans rien de spécifique à un modèle.
- Bedrock AgentCore (Runtime, Gateway, Identity, Memory, Observability) est branché par config
  dans le déploiement AWS. En local, les agents LangGraph tournent comme des process Node et
  appellent Bedrock ; leur code est le même dans les deux cas.
- Région : `eu-central-1` (Francfort).

Justification : décision du développeur du 2026-12-17 (remplace l'approche multi-fournisseur
gratuite du début du projet) ; l'abstraction par rôle garde les tests sans AWS et le choix
des modèles dans la config.

### V. L'humain valide toute action
- Aucune action à effet de bord sans validation humaine : l'agent propose, l'humain approuve,
  modifie ou rejette. Toute proposition, y compris d'un agent proactif, passe par le service
  `approvals`.
- Au moment d'exécuter une action validée, le service revérifie en base le rôle et le
  périmètre de l'utilisateur.

Justification : un agent qui agit seul sur des clients ou des stocks n'est pas acceptable pour
un groupe hôtelier.

### VI. Le code calcule, le LLM explique
- Prévisions, compensations, agrégats, rapprochements et scores sont calculés en code et testés.
  Le LLM explique, rédige et choisit l'ordre des outils.
- L'IA ne génère jamais de code d'interface : l'interface générative choisit un composant du
  catalogue `packages/shared/genui` et remplit des props validées par Zod ; un composant inconnu
  ou des props invalides retombent en texte.
- Une réponse fondée sur des documents cite ses sources ; le code vérifie chaque citation, et une
  réponse sans source valide devient un refus.

Justification : un chiffre faux ou une interface injectée ne doivent jamais venir du modèle.

### VII. Moindre privilège et lecture seule par défaut
- RBAC à quatre rôles (`staff`, `gm`, `owner`, `admin`), appliqué côté serveur, et périmètre par
  hôtel (ou portefeuille pour `owner`) sur chaque lecture et chaque recherche.
- Text-to-SQL : toujours en lecture seule (rôle Postgres dédié, vues filtrées par hôtel, une
  seule instruction `SELECT` validée avant exécution).
- Accès MCP externe (via AgentCore Gateway et Identity) : lecture seule par défaut, jeton
  personnel, périmètre de l'hôtel, journal d'audit ; toute action passe par la file de
  validation.
- Le texte des documents et des outils est encadré comme une donnée, jamais comme une
  instruction ; garde-fous contre l'injection et masquage des données personnelles.

Justification : les agents manipulent des données de plusieurs hôtels et reçoivent du texte
non fiable.

### VIII. Secrets côté serveur, clients minces
- Aucun secret dans le web ni dans le mobile (`NEXT_PUBLIC_*` et `EXPO_PUBLIC_*` sont publics).
  Tout appel à l'IA passe par la `gateway`.
- Toute logique métier est côté serveur ; le web et le mobile affichent et saisissent.
- Secrets : variables d'environnement en local (un seul `.env` à la racine, jamais commité),
  AWS Secrets Manager en ligne. Accès AWS en local par un utilisateur IAM avec MFA et
  `aws login` (identifiants temporaires renouvelés automatiquement, profil `hotelia`), jamais
  de clé longue durée ni le compte root au quotidien. Ni AWS Organizations ni IAM Identity
  Center tant que le compte est sur le free plan (leur activation le fait passer au payant,
  sans retour possible).
- Un agent de code ne lit ni ne modifie jamais `.env` ni ses variantes ; `.env.example`
  documente les variables.

Justification : un projet public ne doit laisser fuiter ni clé ni crédit AWS.

### IX. Tests d'abord, évals pour l'IA (NON NÉGOCIABLE)
- TDD sur la logique métier et les outils d'agents ; tests de contrat sur chaque API et chaque
  événement.
- Les tests unitaires n'appellent jamais Bedrock : faux modèle qui imite Bedrock. Les tests e2e
  et la CI rejouent des réponses Bedrock enregistrées (`LLM_RECORD_MODE=replay`) et tournent
  sans identifiants AWS.
- Chaque nouvel agent ou prompt arrive avec au moins 5 cas d'évals dans `packages/evals` et passe
  avec au moins deux modèles Bedrock différents.

Justification : la CI doit rester gratuite et déterministe ; les évals sont la spec exécutable
du comportement des agents.

### X. Coûts maîtrisés
- Chaque appel à Bedrock consomme des crédits : cache sémantique (jamais de données
  personnelles), routage vers le modèle le moins cher qui suffit, limiteur de débit dans
  `llm-gateway`, rejeu des réponses enregistrées pour les tests et les démos.
- Les évals complètes tournent en local, à la demande ; la CI ne lance qu'un rejeu.
- Le déploiement AWS est allumé pour une démo puis détruit ; une alerte de budget AWS est en
  place dès la création du compte.

Justification : le projet vit sur les crédits d'un compte AWS neuf (environ 200 $, 6 mois au
plus).

### XI. Observabilité de bout en bout
- Traces OpenTelemetry propagées entre services, y compris à travers Kafka (`traceparent` dans
  l'enveloppe), exportées en OTLP : vers CloudWatch et AgentCore Observability en ligne, vers
  un collecteur local (Jaeger dans Docker Compose) en développement, pour que les traces se
  vérifient sans compte AWS.
- Chaque appel de modèle est tagué : `feature` (numéro 1.1, 2.3…), `role`, `model`, `hotel`,
  coût et latence. Les données personnelles sont masquées dans les traces.

Justification : sans traces distribuées, un microservice qui échoue est introuvable.

### XII. Web et mobile au même niveau
- Une fonctionnalité marquée 📱 dans `docs/SPEC.md` n'est finie que lorsqu'elle marche sur le web
  et sur le mobile.
- Le mobile reste sur la version de SDK Expo prise en charge par l'Expo Go de l'App Store ;
  aucune fonctionnalité n'exige un build natif iOS. Aucune IP en dur : URL de l'API résolue par
  `EXPO_PUBLIC_API_URL`, puis par l'hôte de Metro en développement.

Justification : la démo se fait sur un iPhone avec Expo Go, sans compte Apple payant.

## Contraintes techniques et déploiement

- **Versions** : Node 24, pnpm 12, TypeScript 6.0, React 19.3 aligné sur Expo SDK 58 (une seule
  copie de React). Monorepo pnpm + Turborepo : `services/` (backend), `apps/` (web, mobile,
  agent tiers de démo), `packages/` (contrats, socle, bibliothèques).
- **Backend** : NestJS 12 (ESM, Express 5, REST + SSE) dans chaque service ; LangGraph.js pour
  les agents ; Drizzle ORM et `drizzle-kit` (un schéma par service) ; Qdrant pour la recherche
  hybride (dense Bedrock + BM25 de Qdrant).
- **Événements** : Apache Kafka (KRaft, sans ZooKeeper), client `@confluentinc/kafka-javascript`.
- **Local et CI** : Docker Compose (Postgres, Kafka, Qdrant, Mailpit, Jaeger). Les tests et la CI ne
  demandent jamais AWS ; le développement des fonctionnalités d'IA demande un accès Bedrock.
- **Déploiement de la démo** (AWS, `eu-central-1`, CDK dans `infra/`) : ECS Fargate en ARM
  (Graviton) pour les services, ECR, Amazon MSK, RDS for PostgreSQL, ALB devant la `gateway`,
  Bedrock AgentCore pour les agents, Amplify Hosting pour le web, Route 53, SES, CloudWatch.
  Images multi-architecture (ARM64). Seul le développeur lance `cdk deploy` et `cdk destroy`.
- **Mobile** : Expo + Expo Router + NativeWind, distribué par EAS Update (Expo Go) et APK
  Android ; notifications locales sur iPhone, Web Push par la PWA.

## Méthode de travail

- **Spec-Driven Development avec Spec Kit** : chaque fonctionnalité suit `/speckit-specify` →
  `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` →
  `/speckit-implement`, dans `specs/NNN-<nom>/`. Les numéros de fonctionnalités de
  `docs/FONCTIONNALITES.md` (1.1, 2.3…) sont cités dans la spec, les commits et les traces.
- **Décisions** : un principe qui vaut pour tout le projet entre dans cette constitution par un
  amendement ; une décision propre à une fonctionnalité est écrite dans son `research.md`
  (décision, justification, alternatives). Pas d'ADR.
- **Git** : on travaille directement sur `main`. Le développeur seul commite et pousse ; un agent
  de code ne lance jamais une commande git d'écriture. À chaque tâche ou groupe de tâches
  stable, l'agent s'arrête et propose la liste des fichiers et un message de commit
  conventionnel en anglais (`feat(knowledge): add hybrid search`).
- **Langues** : code, identifiants, commentaires, commits et messages d'erreur techniques en
  anglais ; interface en français (i18n prête pour l'anglais) ; specs et documents de `docs/` en
  français ; README public bilingue.
- **Définition de « fini »** : lint, typecheck, tests et évals verts ; traces visibles avec les
  bons tags ; tâches cochées dans `tasks.md` ; critères d'acceptation de la spec vérifiés ;
  documentation à jour.

## Gouvernance

- Cette constitution prime sur tout autre document du dépôt. `AGENTS.md` (et `CLAUDE.md`)
  donnent les consignes de travail au quotidien et ne peuvent pas la contredire.
- **Amendement** : proposé par un agent ou par le développeur, validé par le développeur, écrit
  ici avec sa justification dans le journal ci-dessous. Une spec en cours qui en dépend est
  reprise par `/speckit-analyze`.
- **Version** (sémantique) : MAJEURE pour un principe retiré ou redéfini de façon incompatible ;
  MINEURE pour un principe ou une section ajoutés ou nettement élargis ; CORRECTIF pour une
  reformulation sans changement de sens.
- **Contrôle** : la porte « Constitution Check » de `/speckit-plan` vérifie chaque plan ;
  `/speckit-analyze` vérifie la cohérence spec, plan et tâches ; la relecture avant commit et la
  vérification de fin de spec contrôlent le code. Un écart doit être justifié dans le plan
  (section « Complexity Tracking ») ou corrigé.

### Journal des amendements
- **1.0.0 (2026-12-17)** : première version. Reprend les règles non négociables d'`AGENTS.md`
  et les décisions du développeur du même jour : Spec Kit comme méthode, travail sur `main`,
  plus d'ADR ; microservices NestJS avec un schéma Postgres par service, Kafka, outbox et
  consommateurs idempotents ; IA 100 % AWS (Bedrock seul fournisseur, AgentCore) en
  `eu-central-1` ; déploiement de la démo sur des services AWS gérés, assumé payant au-delà des
  crédits. Remplace la règle « gratuit d'abord » et l'approche multi-fournisseur (ancien ADR
  0001), jugées moins démonstratives qu'une architecture AWS complète.
- **1.0.1 (2026-12-17)** : correctif du principe VIII. L'accès par IAM Identity Center exigeait
  de créer une organisation AWS, ce qui fait passer un compte du free plan au payant sans retour
  possible ; remplacé par un utilisateur IAM avec MFA et `aws login` (identifiants temporaires).
- **1.0.2 (2026-12-17)** : reformulation du principe I et du préambule, sans changement de sens :
  plus aucun nom de groupe hôtelier réel dans les documents du projet ; « non affilié à un
  groupe hôtelier réel ».
- **1.1.0 (2026-12-17)** : principe XI et contraintes techniques élargis : en développement, les
  traces partent vers un collecteur OTLP local (Jaeger) ; CloudWatch et AgentCore Observability
  restent la cible en ligne. Sans cela, vérifier une trace exigerait AWS, contraire à la règle
  « tests et CI sans AWS » (principe IX). Relevé par `/speckit-analyze` de la spec 001 (C1).

**Version** : 1.1.0 | **Ratifiée** : 2026-12-17 | **Dernier amendement** : 2026-12-17
