# Contrats internes entre services

Appels HTTP entre services, en réseau privé, jamais exposés au web. Chaque appel porte le jeton de
l'utilisateur (`Authorization: Bearer`, revérifié par JWKS) et `traceparent`. Schémas Zod dans
`packages/shared` (préfixe `internal`) ; chaque service a un test de contrat sur ses routes.

## `identity`
| Route | Rôle |
|---|---|
| `GET /.well-known/jwks.json` | clés publiques ES256 (`kid`), sans authentification, cache 10 min chez les clients |
| routes `/auth/*`, `/me`, `/hotels`, `/admin/users` | mêmes contrats que la gateway (relais) |
| `GET /health` | état (Postgres) |

## `knowledge`
| Route | Corps / réponse |
|---|---|
| `POST /internal/procedures/ask` | `askProcedureRequestSchema` → flux SSE identique au contrat public |
| `POST /internal/documents/{id}/link` | → `documentLinkSchema` ou 404 (hors périmètre ou absent) |
| `GET /documents/{id}/file?token=…` | PDF ; jeton HMAC (`KNOWLEDGE_LINK_SECRET`), 5 min, lié à `sub` et `documentId` |
| `POST /internal/index/reindex` | rôle `admin` ; relance l'indexation (utilisé par `pnpm rag:reindex`) → `{ indexed, replaced, removed }` |
| `GET /health` | Postgres, Qdrant (version ≥ 1.15.3), Kafka |

## `llm-gateway`
Appelé seulement par le transport `gateway` de `packages/llm`. Le jeton utilisateur sert aux tags
(`hotel`) et au contrôle d'accès ; le corps porte `feature` (ex. `1.1`).

| Route | Corps | Réponse |
|---|---|---|
| `POST /v1/chat` | `{ role, messages[], tools?, feature, stream: boolean, maxTokens? }` (messages au format LangChain sérialisé) | `stream: false` → message complet + `usage` ; `stream: true` → SSE `chunk` / `usage` / `error` / `done` |
| `POST /v1/embeddings` | `{ inputs: string[] (≤ 64), inputType: "document" \| "query", feature }` | `{ model, dimensions, vectors: number[][] }` |
| `POST /v1/rerank` | `{ query, documents: string[] (≤ 50), topN, feature }` | `{ model, results: [{ index, score }] }` |
| `GET /v1/roles` | — | rôle → modèle, secours, capacités, état (sert à `pnpm llm:check`) |
| `GET /health` | — | état et mode d'enregistrement (`off` / `record` / `replay`) |

Erreurs : `429` (limiteur interne, `Retry-After`), `503` (tous les modèles du rôle indisponibles),
`422` (rôle sans la capacité demandée). En `replay`, une requête absente des enregistrements
renvoie `409 replay_miss` (jamais d'appel réseau).

## Squelettes (`guests`, `operations`, `insights`, `distribution`, `approvals`, `orchestrator`)
`GET /health` seulement : Postgres (avec le rôle du service), Kafka.
