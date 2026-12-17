# Contrat du flux SSE — `POST /procedures/ask`

Format Server-Sent Events : une ligne `event: <type>`, une ligne `data: <JSON>`, une ligne vide.
Chaque `data` est validé par `procedureStreamEventSchema` (union discriminée Zod sur `type`, dans
`packages/shared`) côté serveur avant émission et côté client à la lecture
(`streamProcedureAnswer()` de `packages/api-client`, réutilisé par le mobile en spec 005).

| `type` | `data` | Quand |
|---|---|---|
| `token` | `{ "type": "token", "text": string }` | à chaque morceau de texte rédigé ; le texte peut contenir des marqueurs `[1]`…`[5]` |
| `citations` | `{ "type": "citations", "citations": [{ "marker": 1, "documentId": "procedure-securite", "title": "Procédure sécurité des hôtels du groupe", "page": 12 }] }` | une fois, après la rédaction, si au moins une citation est valide ; seules les citations vérifiées en code y figurent |
| `refusal` | `{ "type": "refusal", "reason": "no_source" \| "no_valid_citation" \| "out_of_scope", "message": string }` | une fois, à la place de `citations`, quand aucun passage autorisé ne répond ou qu'aucune citation n'est valide ; le client **remplace** le texte déjà affiché par `message` (dans la langue de la question) |
| `error` | `{ "type": "error", "code": "model_unavailable" \| "timeout" \| "internal", "message": string }` | erreur après le début du flux ; jamais de réponse inventée |
| `done` | `{ "type": "done", "traceId": string }` | toujours en dernier (sauf coupure réseau) |

Ordre garanti : `token*` puis exactement un de (`citations` | `refusal` | `error`), puis `done`.
Un refus sans passage (`no_source`) peut arriver sans aucun `token`.

Comportement réseau :
- en-têtes `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no` ;
- commentaire `: ping` toutes les 15 s si rien n'a été émis ;
- si le client coupe la connexion, la gateway annule l'appel à `knowledge`, qui annule l'appel à
  `llm-gateway` (pas de jetons consommés pour rien) ;
- session expirée pendant le flux : le flux en cours se termine normalement (le jeton a été vérifié
  à l'ouverture) ; la requête suivante reçoit 401 et le web propose de se reconnecter.

Exemple :

```text
event: token
data: {"type":"token","text":"Désactivez immédiatement l'ancienne carte "}

event: token
data: {"type":"token","text":"dans le système de serrures [1], puis vérifiez l'identité du client [1]."}

event: citations
data: {"type":"citations","citations":[{"marker":1,"documentId":"procedure-securite","title":"Procédure sécurité des hôtels du groupe","page":12}]}

event: done
data: {"type":"done","traceId":"4bf92f3577b34da6a3ce929d0e0e4736"}
```
