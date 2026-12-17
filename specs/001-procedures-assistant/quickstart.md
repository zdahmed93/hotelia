# Quickstart — vérifier la spec 001 de bout en bout

Guide de vérification, pas d'implémentation. Contrats : [contracts/](contracts/) ; données :
[data-model.md](data-model.md).

## Prérequis
- Docker Desktop lancé ; Node 24 ; `pnpm i`.
- `.env` rempli d'après `.env.example` (clé privée JWT générée par `pnpm keys:generate`,
  `KNOWLEDGE_LINK_SECRET`, `AWS_PROFILE=hotelia`, `AWS_REGION=eu-central-1`, modèles par rôle).
- Pour appeler Bedrock (étapes 4 et 6 seulement) : `aws login --profile hotelia` dans ton terminal.

## 1. Infrastructure et données
```bash
docker compose up -d          # Postgres, Kafka, Qdrant, Mailpit, Jaeger
pnpm db:migrate               # migrations de chaque service, schémas et rôles
pnpm db:seed                  # 12 hôtels, 5 comptes de démo
pnpm fixtures:generate        # PDF et documents.json (si absents)
```
Attendu : `docker compose ps` montre 5 conteneurs sains ; `pnpm db:migrate` liste un schéma par
service.

## 2. Services
```bash
pnpm dev                      # 10 services + web  (ou pnpm dev:core : gateway, identity,
                              #  llm-gateway, knowledge, web)
```
Attendu : `curl localhost:4000/health` indique la gateway et les services joints en bon état ;
chaque service répond sur son port (4010 à 4090) à `/health`.

## 3. Connexion sans régression (User Story 1)
- Ouvrir `http://localhost:3000`, se connecter avec chacun des 5 comptes (mot de passe
  `DEMO_PASSWORD`), recharger, se déconnecter.
- Attendu : accueil identique à aujourd'hui ; Sophie voit 5 hôtels ; un ancien refresh token est
  refusé après déconnexion.
- Automatisé : `pnpm e2e` (scénarios de connexion repris).

## 4. Indexation
```bash
pnpm rag:reindex              # appelle knowledge ; embeddings via llm-gateway (Bedrock)
```
Attendu : `{ indexed: ~15, replaced: 0, removed: 0 }` au premier passage, puis
`{ indexed: 0, replaced: 0, removed: 0 }` au second (idempotent) ; un événement
`knowledge.document.indexed` par document sur le topic `hotelia.knowledge`. Les documents de piège
de `generated/eval/` n'apparaissent pas.

## 5. Parcours de Léa (User Stories 2 à 5)
Connectée en Léa, page « Savoir » :
| Question | Attendu |
|---|---|
| « Un client a perdu sa carte de chambre, quelle est la procédure ? » | texte progressif ; puce « Procédure sécurité des hôtels du groupe, page 12 » ; un clic ouvre le PDF à la page 12 |
| « A guest lost their room key card, what should I do? » | réponse en anglais, mêmes sources |
| « Un cliente perdió su tarjeta, ¿qué hago? » | réponse en espagnol |
| « Quel temps fera-t-il demain ? » | refus explicite, aucune citation |
| une question sur la politique de relogement (réservée aux managers) | refus pour Léa ; réponse sourcée pour Marc (`gm`) |
| 11 questions en moins d'une minute | la 11e est refusée temporairement |

Avec un document hors périmètre : `POST /api/documents/<id>/link` renvoie 404 pour Léa.

## 6. Évaluations
```bash
pnpm evals --feature 1.1                       # local, Bedrock, enregistre les réponses
pnpm evals --feature 1.1 --model <second modèle agent>
pnpm evals:smoke                               # rejoué, sans AWS (comme en CI)
```
Attendu : ≥ 90 % de réussite avec chacun des deux modèles (SC-004) ; 0 citation hors périmètre
(SC-005) ; bonne page dans les 5 premiers passages pour les 20 questions (SC-003, rapport de
recherche seule).

## 7. Traces
- Ouvrir Jaeger (`http://localhost:16686`), service `gateway`, opération `POST /procedures/ask`.
- Attendu (SC-009) : une seule trace qui traverse `gateway` → `knowledge` → `llm-gateway`, avec
  les spans d'embeddings, de rerank et de rédaction, chacun tagué `hotelia.feature=1.1`, modèle,
  jetons, durée et coût.

## 8. CI sans AWS
```bash
env -u AWS_PROFILE -u AWS_REGION pnpm test && LLM_RECORD_MODE=replay pnpm e2e
```
Attendu : tout passe sans identifiants AWS (SC-008), comme dans GitHub Actions.
