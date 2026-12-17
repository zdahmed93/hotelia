# Data Model — Spec 001

Un schéma Postgres et un rôle par service (research R5). Les tables marquées *repris* existent
déjà dans `packages/db/src/schema.ts` (schéma `public`) et passent dans le schéma `identity`
sans changement de colonnes. Les schémas Zod partagés vivent dans `packages/shared`.

## Schéma `identity` (service `identity`)

| Table | Colonnes clés | Règles |
|---|---|---|
| `hotels` *(repris)* | `id` uuid, `code` unique, `name`, `brand`, `city` | `brand` ∈ marques fictives ; upsert par `code` au seed |
| `users` *(repris)* | `id`, `email` unique (minuscules), `display_name`, `role` (`staff`/`gm`/`owner`/`admin`), `hotel_id` nullable, `password_hash` (argon2id), `disabled_at` | `staff`/`gm` ⇒ `hotel_id` non nul ; `owner`/`admin` ⇒ nul |
| `owner_hotels` *(repris)* | `owner_id`, `hotel_id` (PK composée) | portefeuille d'un `owner` |
| `refresh_tokens` *(repris)* | `id`, `user_id`, `family_id`, `token_hash` unique (HMAC), `client` (`web`/`mobile`), `expires_at`, `revoked_at`, `replaced_by_id`, `client_fingerprint` | rotation ; réutilisation ⇒ révocation de la famille |
| `outbox` | voir « Tables communes » | pas d'événement d'identité publié dans cette spec |

**Claims de l'access token** (ES256, 15 min, schéma `accessTokenClaimsSchema` dans `shared`) :
`sub` (uuid utilisateur), `role`, `hotelIds` (uuid[] : hôtel du `staff`/`gm`, portefeuille de
l'`owner`, vide pour `admin` = tous), `brands` (codes de marque correspondants ; vide pour
`admin` = toutes), `iat`, `exp`, en-tête `kid`.

## Schéma `knowledge` (service `knowledge`)

| Table | Colonnes clés | Règles |
|---|---|---|
| `documents` | `id` (slug, ex. `procedure-securite`), `title`, `brand` nullable (null = groupe), `roles` (text[]), `language` (`fr`/`en`/`es`), `topic`, `version` (`vX.Y`), `file` (chemin relatif sous `packages/fixtures/generated/`), `pages`, `checksum` (SHA-256 du PDF), `indexed_at`, `embedding_model` | source = `documents.json` des fixtures ; jamais les fichiers sous `generated/eval/` (FR-016) |
| `outbox` | commune | événements `knowledge.document.indexed` / `.removed` |

**Passages** (dans Qdrant, collection `standards__<modèle>` ; schéma `passageSchema` repris de
`packages/rag`) : `id` stable `<document>:<version>:p<page>:<n>`, `documentId`, `title`, `brand`
(nullable), `roles`, `language`, `topic`, `version`, `page`, `heading`, `text` ; vecteurs `dense`
(rôle `embedding`) et `bm25` (Qdrant). Index de payload sur `brand`, `roles`, `documentId`.

**Cycle de vie d'un document** : absent → indexé (`indexed_at`, événement `indexed`) ; checksum
ou version modifiés → passages remplacés (événement `indexed` avec `replaced: true`) ; retiré de
`documents.json` → passages supprimés (événement `removed`).

**Règle de périmètre** (FR-007, utilisée par la recherche et par le service des PDF) : un passage
ou document est visible si `role ∈ roles` **et** (`brand` est nul **ou** `brand ∈ claims.brands`
**ou** `claims.role = admin`).

## Schéma `llm_gateway` (service `llm-gateway`)

| Table | Colonnes clés | Règles |
|---|---|---|
| `model_calls` | `id`, `trace_id`, `role`, `model_id`, `feature` (ex. `1.1`), `hotel_id` nullable, `input_tokens`, `output_tokens`, `cost_usd` (numeric), `latency_ms`, `outcome` (`ok`/`fallback`/`error`/`replayed`), `created_at` | jamais de texte de prompt ni de réponse (pas de données personnelles) ; sert à l'écran « Modèles » (spec 014) |

Les enregistrements de réponses (`LLM_RECORD_MODE`) restent des fichiers (`.llm-recordings/`,
clé = hachage de la requête normalisée), comme aujourd'hui.

## Schémas `guests`, `operations`, `insights`, `distribution`, `approvals`, `orchestrator`

Squelettes : le schéma et le rôle existent, avec seulement les tables communes `outbox` et
`processed_events`. Leurs tables métier arrivent avec leurs specs.

## Tables communes (dans chaque schéma, créées par `packages/events`)

| Table | Colonnes | Règles |
|---|---|---|
| `outbox` | `id` (uuid v7 = id de l'événement), `topic`, `key`, `envelope` (jsonb), `created_at`, `published_at` nullable, `attempts` | écrite dans la transaction métier ; relais : lots `FOR UPDATE SKIP LOCKED`, `published_at` posé après accusé de Kafka |
| `processed_events` | `consumer`, `event_id` (clé primaire composée), `processed_at` | insérée dans la transaction de l'effet ; un doublon (même consommateur, même événement) ⇒ effet ignoré ; deux consommateurs d'un même service traitent chacun l'événement une fois |

## Entités d'échange (Zod, `packages/shared`)

- **`AskProcedureRequest`** : `question` (1 à 500 caractères, espaces rognés).
- **Événements SSE** (`procedureStreamEventSchema`, union discriminée sur `type`) : voir
  [contracts/procedures-sse.md](contracts/procedures-sse.md).
- **`Citation`** : `marker` (1-5), `documentId`, `title`, `page`.
- **`DocumentLink`** : `url` (relative, avec jeton), `expiresAt`.
- **`EventEnvelope<T>`** : voir [contracts/events.md](contracts/events.md).

Questions et réponses ne sont **pas** stockées (spec, Assumptions) : elles n'existent que dans le
flux SSE et, sans leur texte, dans les traces et `model_calls`.
