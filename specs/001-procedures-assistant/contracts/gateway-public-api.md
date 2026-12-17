# Contrat public — service `gateway`

Seul point d'entrée du web (et du mobile en spec 006). L'OpenAPI 3.1 est **généré** depuis les
contrôleurs de la `gateway` et les schémas Zod de `packages/shared` (`pnpm api:generate`) ; ce
document en fixe le contenu attendu. Le web l'appelle via la réécriture `/api/*` de Next.js.

Authentification : `Authorization: Bearer <access token>` (ES256, vérifié par JWKS) sauf mention
contraire. Erreurs : corps `errorResponseSchema` (`statusCode`, `error`, `message`), sans détail
technique.

## Routes reprises sans changement (User Story 1)

| Méthode et chemin | Auth | Corps / réponse | Relayé vers |
|---|---|---|---|
| `POST /auth/login` | — | `loginRequestSchema` → `authResponseSchema` ; web : refresh token en cookie httpOnly ; mobile (`client: "mobile"`) : dans la réponse | `identity` |
| `POST /auth/refresh` | cookie ou corps | `refreshRequestSchema` → `authResponseSchema` (rotation) | `identity` |
| `POST /auth/logout` | cookie ou corps | 204 ; famille de refresh tokens révoquée | `identity` |
| `GET /me` | Bearer | `meResponseSchema` | `identity` |
| `GET /hotels` | Bearer | `hotelListResponseSchema` (hôtels du périmètre) | `identity` |
| `GET /admin/users` | Bearer, `admin` | `adminUserListResponseSchema` | `identity` |
| `GET /health` | — | `healthResponseSchema` (état de la gateway et des services joints) | — |

Limiteur de `/auth/*` : conservé dans `identity` (mêmes seuils qu'aujourd'hui). Les tests
existants d'`apps/api` (`auth.e2e`, `rbac.e2e`, `throttle.e2e`, `openapi`) sont rejoués contre la
gateway.

## Nouvelles routes (assistant procédures)

### `POST /procedures/ask`
- Auth : Bearer, tout rôle.
- Corps : `{ "question": string }` (1 à 500 caractères après rognage) — `askProcedureRequestSchema`.
- Réponse : `200`, `Content-Type: text/event-stream`, flux décrit dans
  [procedures-sse.md](procedures-sse.md).
- Erreurs avant flux : `400` (question vide ou trop longue), `401`, `429` (plus de 10 questions par
  minute pour cet utilisateur ; en-tête `Retry-After`).
- Relayé vers `knowledge` `POST /internal/procedures/ask` avec le jeton de l'utilisateur.

### `POST /documents/{documentId}/link`
- Auth : Bearer.
- Réponse `200` : `{ "url": "/api/documents/{documentId}/file?token=…", "expiresAt": ISO-8601 }`
  — `documentLinkSchema`. Le web ouvre `url` + `#page=N`.
- Erreurs : `404` si le document n'existe pas **ou** n'est pas dans le périmètre de l'utilisateur
  (même réponse dans les deux cas : on ne révèle pas son existence).

### `GET /documents/{documentId}/file?token=…`
- Auth : le jeton signé de l'URL (pas de Bearer : ouverture dans un nouvel onglet).
- Réponse `200` : `application/pdf`, `Content-Disposition: inline`, `Cache-Control: private,
  no-store`.
- Erreurs : `403` si le jeton est invalide, expiré (5 min) ou émis pour un autre document ;
  `404` si le document a été retiré depuis.

## Contrôles attendus par les tests de contrat
- Chaque route ci-dessus est présente dans l'OpenAPI généré, avec ses schémas.
- `/procedures/ask` refuse 501 caractères (400) et accepte 500.
- La 11e question en moins d'une minute reçoit 429.
- Un `staff` d'une marque obtient 404 sur le lien d'un document d'une autre marque ou réservé au
  rôle `gm`.
