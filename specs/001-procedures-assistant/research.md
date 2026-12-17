# Research — Spec 001 : socle de la plateforme et assistant procédures

Format de chaque décision : **Décision** · **Justification** · **Alternatives écartées**.
Les décisions qui valent pour tout le projet sont dans la constitution ; celles-ci sont propres à
cette spec (et en reprennent le contexte : ancien plan de la phase 2, ancien ADR 0002, consultables
dans l'historique git, commit `54aee8c`).

## R1. Ordre d'extraction des services

- **Décision** : (1) `service-kit`, `events` et les 10 squelettes ; (2) `identity` extrait de
  `apps/api` ; (3) `gateway` qui reprend les routes publiques et remplace `apps/api` derrière la
  réécriture `/api/*` du web ; (4) `llm-gateway` ; (5) `knowledge` ; (6) page web ; (7) évals ;
  puis suppression d'`apps/api`.
- **Justification** : la connexion (User Story 1) reste fonctionnelle à chaque étape ; chaque
  étape est testable et commitable seule ; le web ne change pas d'URL (`gateway` écoute sur 4000).
- **Alternatives écartées** : tout réécrire d'un coup (régression invisible jusqu'à la fin) ;
  garder `apps/api` comme `gateway` (mélange BFF et logique d'identité, contraire au principe III).

## R2. Socle commun `packages/service-kit`

- **Décision** : un paquet qui fournit `bootstrapService({ name, module, port })` : config Zod
  (variables communes + celles du service), initialisation OpenTelemetry avant NestJS, garde JWT
  par JWKS (`jose`, cache des clés), décorateurs `@CurrentUser()` / `@Roles()`, filtre d'erreurs
  au format `errorResponseSchema`, pipe Zod, contrôleur `/health` (Postgres, et Kafka si utilisé),
  fabrique Drizzle liée au schéma du service, arrêt propre (SIGTERM).
- **Justification** : 10 services identiques sur ces points ; la constitution autorise un socle
  technique partagé, pas du code métier. Reprend le code existant d'`apps/api/src/common`.
- **Alternatives écartées** : copier ce code dans chaque service (dérive) ; NestJS « microservices
  transport » (TCP/Kafka) pour les appels synchrones (moins lisible, OpenAPI perdu).

## R3. Identité et jetons

- **Décision** : `identity` reprend tel quel le métier d'`apps/api/src/auth` et `hotels` (argon2,
  refresh token en rotation, empreinte, révocation, throttler sur `/auth/*`, cookie httpOnly pour
  le web, `client: "mobile"`). Seul changement : l'access token passe de HS256 (secret partagé) à
  **ES256** (clé privée dans `identity`, clé publique exposée sur `/.well-known/jwks.json`).
  Claims : `sub`, `role`, `hotelIds`, `brands` (marques visibles, calculées à l'émission), `iat`,
  `exp` (15 min), `kid`.
- **Justification** : FR-002 (chaque service vérifie seul, sans appeler `identity`) ; un secret
  HS256 partagé par 10 services permettrait à chacun de forger des jetons. `brands` évite à
  `knowledge` d'interroger `identity` pour filtrer par marque.
- **Alternatives écartées** : EdDSA (support Node et `jose` correct, mais ES256 est plus répandu
  côté AWS/ALB) ; introspection du jeton à chaque requête (latence, couplage) ; Amazon Cognito
  (hors périmètre de la constitution : `identity` maison).
- **Clés en local** : générées par `pnpm keys:generate` dans un dossier ignoré par git, chemin dans
  `.env` (`JWT_PRIVATE_KEY_PATH`). En ligne : Secrets Manager (spec 005).

## R4. Gateway (BFF)

- **Décision** : `gateway` déclare **explicitement** chaque route publique (contrôleurs minces,
  schémas Zod de `packages/shared`), vérifie le JWT, applique le limiteur, puis appelle le service
  concerné avec un client HTTP interne typé, en **transmettant le jeton de l'utilisateur**. Les
  routes `/auth/*` sont relayées vers `identity` avec leurs cookies. L'OpenAPI 3.1 unique est
  généré depuis ces contrôleurs (`pnpm api:generate`).
- **Justification** : un contrat public stable et lisible (FR-003) ; chaque service revérifie le
  jeton (défense en profondeur) ; le mobile (spec 006) réutilise le même contrat.
- **Alternatives écartées** : proxy générique par préfixe d'URL (contrat public implicite, OpenAPI
  à fusionner) ; jeton de service interne à la place du jeton utilisateur (perte du contexte
  utilisateur dans `knowledge`).

## R5. Données : schéma et rôle par service

- **Décision** : une base `hotelia` ; un schéma par service (`identity`, `knowledge`,
  `llm_gateway`, `guests`…) ; un rôle Postgres par service, propriétaire de son schéma, sans droit
  sur les autres. Chaque service a son `drizzle.config.ts` (`schemaFilter`) et ses migrations
  `services/<nom>/drizzle/` ; `pnpm db:migrate` les applique toutes ; un script SQL d'amorçage
  crée schémas et rôles (Docker : `docker/postgres/init`). Les tables actuelles (`public`)
  passent dans le schéma `identity` par une nouvelle migration générée ; les données de démo sont
  recréées par `pnpm db:seed`.
- **Justification** : principe III au moindre coût (une seule instance en local et sur RDS) ;
  l'isolation est vérifiable (test : le rôle `knowledge` ne lit pas `identity.users`).
- **Alternatives écartées** : une base par service (sauvegardes et connexions multipliées) ;
  schéma partagé avec conventions (isolation non vérifiable).

## R6. Événements : Kafka, enveloppe, outbox

- **Décision** : `packages/events` : enveloppe Zod (`id` UUID v7, `type`, `version`, `source`,
  `hotelId` nullable, `occurredAt`, `traceparent`, `payload`), un topic par domaine
  (`hotelia.<service>`), clé = `hotelId` ou id de l'agrégat. Outbox : table `outbox` dans le
  schéma du service, écrite dans la transaction métier, relayée par un relais intégré au service
  (lecture par lots avec `FOR UPDATE SKIP LOCKED`, publication, marquage). Consommateur : table
  `processed_events` (clé primaire = id de l'événement) dans la même transaction que l'effet.
  Kafka KRaft un nœud (`apache/kafka`) dans Docker Compose ; client
  `@confluentinc/kafka-javascript` (API compatible KafkaJS).
- **Événement réel de cette spec** : `knowledge.document.indexed` (v1) à chaque document indexé
  ou remplacé, `knowledge.document.removed` (v1) à chaque retrait. Aucun consommateur métier
  encore (le premier arrive en spec 003) : un test d'intégration consomme et vérifie
  l'idempotence.
- **Justification** : le socle d'événements est exigé par FR-020 et servira dès la spec 003 ;
  l'outbox garantit qu'un événement n'est ni perdu ni publié sans sa donnée.
- **Alternatives écartées** : publier directement après le commit (perte possible) ; Debezium /
  CDC (un service de plus, lourd pour la démo) ; un topic par type (prolifération).

## R7. `packages/llm` et `llm-gateway`

- **Décision** : `packages/llm` garde son API publique par rôle (`getChatModel(role)`,
  `getEmbeddings()`, `getReranker()`, `getStructuredModel()`) et deux **transports** :
  - `bedrock` : utilisé **uniquement dans `llm-gateway`** (`ChatBedrockConverse`,
    `BedrockEmbeddings`, `RerankCommand` du SDK Bedrock Agent Runtime) ;
  - `gateway` : utilisé par les autres services ; renvoie des objets LangChain (`BaseChatModel`,
    `Embeddings`) qui appellent `llm-gateway` en HTTP (chat en SSE pour le streaming, embeddings,
    rerank), avec les tags `feature` / `hotel`.

  Le faux modèle (`fake`) reste pour les tests unitaires. `llm-gateway` porte : résolution
  rôle → modèle (config), vérification des capacités au démarrage, limiteur en mémoire (un seul
  processus), retry puis bascule vers le modèle de secours du rôle, enregistrement / rejeu
  (`LLM_RECORD_MODE`), journal des coûts. Retirés : providers `mistral`, `groq`, `google`,
  `openrouter`, `ollama` ; profils ; Langfuse ; Redis.
- **Justification** : principe IV (quotas et débit en un seul endroit) sans changer l'API vue par
  les agents LangGraph ; la CI rejoue dans `llm-gateway` sans AWS.
- **Alternatives écartées** : chaque service appelle Bedrock directement (quotas éclatés, contraire
  au principe IV) ; API OpenAI-compatible maison (réinvente LangChain, perd les types).

## R8. Modèles Bedrock par rôle (`eu-central-1`)

- **Décision** (identifiants exacts confirmés par `pnpm llm:check` à la première session AWS ;
  jamais en dur hors de la config) :

  | Rôle | Défaut proposé | Secours / second modèle d'évals |
  |---|---|---|
  | `agent` | Claude Haiku (profil d'inférence `eu.`) | Amazon Nova Pro ou Lite (profil `eu.`) |
  | `router` | Amazon Nova Micro | — (pas utilisé dans 1.1) |
  | `judge` | Claude Sonnet (profil `eu.`) | — |
  | `embedding` | Amazon Titan Text Embeddings V2 (1024 dimensions, multilingue) | Cohere Embed Multilingual (si disponible) |
  | `rerank` | Amazon Rerank 1.0 | Cohere Rerank 3.5 |

- **Justification** : Haiku et Nova sont rapides et peu coûteux (SC-002, principe X) ; deux
  familles différentes pour l'`agent` satisfont « deux modèles différents » (SC-004, principe IX) ;
  le Rerank de Bedrock est documenté à Francfort ; Titan V2 couvre FR / EN / ES.
- **Alternatives écartées** : Claude Sonnet pour l'`agent` (plus cher, latence plus forte pour un
  gain faible sur des réponses courtes et sourcées) ; rerank par LLM (ancien choix, plus lent et
  plus cher que l'API Rerank).
- **Risques** : disponibilité réelle d'un modèle en `eu-central-1` ou sur le free plan (accès
  Anthropic via Marketplace) ; repli prévu : Nova pour `agent` et `judge`, Cohere pour
  `embedding` ; un changement d'embeddings impose `pnpm rag:reindex` (collection nommée d'après le
  modèle).

## R9. Recherche hybride (reprise de l'ancien ADR 0002)

- **Décision** : collection Qdrant `standards__<modèle d'embeddings>` ; par passage, un vecteur
  dense (rôle `embedding`) et un vecteur creux BM25 calculé par Qdrant (`qdrant/bm25`, langue du
  document). Requête : Query API de Qdrant, deux `prefetch` (dense : 30, BM25 : 30) fusionnés par
  **RRF**, **filtre de payload** appliqué dans les deux (`brand` ∈ marques du jeton ou `brand` nul,
  `roles` contient le rôle du jeton, `admin` sans filtre de marque) ; puis Rerank Bedrock sur les
  20 premiers, 5 retenus. La question est encodée une seule fois.
- **Justification** : BM25 capte noms de procédures, numéros et termes exacts ; le dense capte le
  sens et les autres langues ; le filtre dans la requête (et non après) garantit qu'aucun passage
  hors périmètre n'entre dans le contexte (SC-005). Le code existant (`PassageStore`, indexeur
  idempotent) est conservé.
- **Alternatives écartées** : dense seul (rate les termes exacts) ; filtre après coup (fuite
  possible, mauvais rappel) ; OpenSearch (service AWS de plus, question tranchée en spec 005 pour
  l'hébergement).

## R10. Agent procédures et citations

- **Décision** : graphe LangGraph `packages/agents/src/knowledge/procedures` : `retrieve` →
  (aucun passage → `refuse`) → `answer` (streaming, passages numérotés `[1]…[5]` encadrés comme
  données dans le prompt, consigne de citer par marqueurs et de répondre dans la langue de la
  question) → `verify` (en code : marqueurs extraits, chacun doit désigner un passage fourni ;
  citations dédupliquées en `{ documentId, title, page }`). Le texte est streamé au fil de l'eau ;
  à la fin, un événement `citations` (vérifiées) ou `refusal` (aucune citation valide) est
  envoyé ; le web remplace alors le texte affiché par le refus. Prompts :
  `packages/agents/src/prompts/procedures.{system,user}.v1.md`.
- **Justification** : FR-008 et FR-009 vérifiés en code (principe VI) sans sacrifier SC-002
  (pas d'attente de la réponse complète avant affichage) ; FR-011 par l'encadrement des passages.
- **Alternatives écartées** : sortie structurée JSON (pas de streaming lisible) ; vérification
  par un second LLM (coût, non déterministe).

## R11. Streaming SSE de bout en bout

- **Décision** : `POST /procedures/ask` (gateway, `text/event-stream`) ; événements typés Zod :
  `token`, `citations`, `refusal`, `error`, `done` (voir `contracts/procedures-sse.md`). La gateway
  relaie le flux de `knowledge` sans le mettre en tampon (en-têtes `Cache-Control: no-cache`,
  `X-Accel-Buffering: no`) et coupe l'appel amont si le client se déconnecte. Côté client,
  `packages/api-client` ajoute `streamProcedureAnswer()` (fetch + lecture du flux + parsing SSE
  + validation Zod), utilisable par le web et le mobile ; la réécriture `/api/*` de Next.js est
  vérifiée pour ne pas bufferiser.
- **Justification** : POST (la question n'apparaît pas dans les URL ni les journaux) ; un seul
  utilitaire pour web et mobile (FR-003, spec 006).
- **Alternatives écartées** : `EventSource` (GET seulement, pas d'en-tête `Authorization`) ;
  WebSocket (bidirectionnel inutile, plus complexe derrière l'ALB et la réécriture Next).

## R12. Ouverture des PDF à la page citée

- **Décision** : `POST /documents/{id}/link` (gateway → knowledge) vérifie le périmètre et renvoie
  une URL `GET /documents/{id}/file?token=…` signée (HMAC côté `knowledge`, 5 minutes, liée à
  l'utilisateur et au document) ; le web ouvre `url#page=N` dans un nouvel onglet.
- **Justification** : l'access token est en mémoire (pas de cookie) : un simple lien ne peut pas
  porter l'en-tête `Authorization` ; une URL signée courte garde le contrôle de périmètre
  (FR-010) et le visualiseur PDF natif (`#page=N`).
- **Alternatives écartées** : blob + URL d'objet (le fragment `#page` n'est pas fiable partout) ;
  cookie d'accès (élargit la surface CSRF).

## R13. Traces

- **Décision** : OpenTelemetry SDK Node initialisé par `service-kit` (instrumentations HTTP /
  Express / undici / pg) ; propagation W3C `traceparent` en HTTP et dans l'enveloppe Kafka ;
  `llm-gateway` crée un span par appel de modèle (attributs `gen_ai.*` : système `aws.bedrock`,
  modèle, jetons ; plus `hotelia.feature`, `hotelia.role`, `hotelia.cost_usd`). Export OTLP vers
  **Jaeger** dans Docker Compose en local ; vers CloudWatch / AgentCore Observability en ligne
  (spec 005). `tracing.ts` de `packages/llm` n'importe plus que `@opentelemetry/api`.
- **Justification** : SC-009 vérifiable en local sans compte cloud ; même instrumentation en
  ligne ; Langfuse retiré (principe XI).
- **Alternatives écartées** : journaux corrélés seulement (pas de vue de bout en bout) ;
  CloudWatch en local (exige AWS pour développer, contraire à FR-018).

## R14. Limiteur et tailles

- **Décision** : `gateway` : 10 questions / minute / utilisateur sur `/procedures/ask` et 500
  caractères max (Zod), `@nestjs/throttler` en mémoire ; `identity` garde son limiteur de
  `/auth/*`. `llm-gateway` : limiteur par modèle (requêtes / minute) en mémoire.
- **Justification** : FR-013 ; un seul processus par service en local et en démo.
- **Alternatives écartées** : Redis (retiré du socle ; à réintroduire seulement si plusieurs
  instances d'un service tournent, décision de la spec 005).

## R15. Accès AWS en développement

- **Décision** : `AWS_PROFILE=hotelia`, `AWS_REGION=eu-central-1` dans `.env` ; identifiants
  temporaires par `aws login` (le fournisseur « login » fait partie de la chaîne par défaut du SDK
  JavaScript v3 récent). Seul `llm-gateway` lit ces variables. Repli documenté si la version du SDK
  ne le prend pas : `aws configure export-credentials --profile hotelia --format env` dans le
  script `dev` de `llm-gateway`.
- **Justification** : constitution, principe VIII (1.0.1).
- **Alternatives écartées** : clés d'accès longue durée (interdites).

## R16. Stratégie de tests

- **Décision** :
  - unitaires (Vitest) : vérification des citations, filtres de périmètre, enveloppe et outbox,
    résolution des rôles, parsing SSE, URL signées ;
  - contrats (supertest) : chaque route publique de la gateway contre l'OpenAPI ; API internes
    de `knowledge` et `llm-gateway` contre leurs schémas Zod ;
  - intégration (Docker : Postgres, Kafka, Qdrant) : indexation + recherche hybride avec faux
    embeddings déterministes ; isolation des rôles Postgres ; outbox → Kafka → consommateur
    idempotent ;
  - e2e (Playwright) : connexion des 5 comptes, question de Léa, ouverture du PDF, refus, accès
    hors périmètre ; `llm-gateway` en `LLM_RECORD_MODE=replay` ;
  - évals (`packages/evals`) : 20 cas, en local sur Bedrock (deux modèles `agent`) puis rejoués en
    CI (`evals:smoke`).
- **Justification** : principe IX ; FR-018 (CI sans AWS).

## R17. Lancement en local

- **Décision** : `docker compose up -d` (Postgres, Kafka, Qdrant, Mailpit, Jaeger ; Redis et
  Langfuse retirés) ; `pnpm dev` lance les 10 services et le web (Turborepo) ; chaque service a son
  port fixe et son `/health`. `pnpm dev:core` lance seulement `gateway`, `identity`,
  `llm-gateway`, `knowledge` et le web.
- **Justification** : 10 process Node (~150 Mo chacun) tiennent sur le Mac ; `dev:core` garde
  une boucle de développement légère.

## R18. Écart mobile (principe XII)

- **Décision** : web seulement dans cette spec ; l'écran mobile de 1.1 est une tâche de la spec 006 ;
  `streamProcedureAnswer()` et les schémas SSE sont écrits pour être réutilisés tels quels.
- **Justification** : décision du développeur du 2026-12-17 (FR-021) ; voir Complexity Tracking.

## Sources
- Bedrock : [modèles par région](https://docs.aws.amazon.com/bedrock/latest/userguide/models-region-compatibility.html),
  [modèles pris en charge](https://docs.aws.amazon.com/bedrock/latest/userguide/models-supported.html),
  [Rerank par région](https://docs.aws.amazon.com/bedrock/latest/userguide/rerank-supported.html).
- LangChain.js : [BedrockEmbeddings](https://docs.langchain.com/oss/javascript/integrations/embeddings/bedrock),
  [ChatBedrockConverse](https://docs.langchain.com/oss/javascript/integrations/chat/bedrock_converse).
- Kafka : [confluent-kafka-javascript](https://github.com/confluentinc/confluent-kafka-javascript).
- AWS : [fournisseur d'identifiants « login »](https://docs.aws.amazon.com/sdkref/latest/guide/feature-login-credentials.html).
