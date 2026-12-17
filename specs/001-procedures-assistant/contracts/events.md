# Contrat des événements Kafka

Enveloppe commune (`eventEnvelopeSchema`, `packages/events`), validée par Zod à l'écriture dans
l'outbox et à la lecture par chaque consommateur :

```json
{
  "id": "0193f5a2-7c1e-7b8a-9d2f-4e5a6b7c8d9e",
  "type": "knowledge.document.indexed",
  "version": 1,
  "source": "knowledge",
  "hotelId": null,
  "occurredAt": "2026-12-17T10:00:00.000Z",
  "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
  "payload": {}
}
```

- `id` : UUID v7 (ordonné dans le temps), clé d'idempotence des consommateurs.
- Topic : `hotelia.<source>` (ici `hotelia.knowledge`) ; clé de message : `hotelId` ou, à défaut,
  l'id de l'agrégat (ici `documentId`), pour garder l'ordre par agrégat.
- Une évolution incompatible d'un payload crée une nouvelle `version` ; les consommateurs ignorent
  (et journalisent) une version qu'ils ne connaissent pas.
- Aucune donnée personnelle dans les payloads.

## Événements publiés dans cette spec

### `knowledge.document.indexed` (v1)
```json
{
  "documentId": "procedure-securite",
  "version": "v1.2",
  "brand": null,
  "language": "fr",
  "passages": 6,
  "embeddingModel": "amazon.titan-embed-text-v2:0",
  "replaced": false
}
```

### `knowledge.document.removed` (v1)
```json
{ "documentId": "old-procedure", "version": "v1.0" }
```

Consommateurs : aucun en production dans cette spec (le premier est prévu en spec 003) ; un test
d'intégration consomme `hotelia.knowledge` deux fois le même événement et vérifie qu'un seul
effet est enregistré (`processed_events`).
