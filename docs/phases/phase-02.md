# Phase 2 — Assistant procédures (1.1)

Plan validé le 25 novembre 2026. Branche : `phase/02-procedures-assistant`.
Référence : phase 2 de `docs/ROADMAP.md`, 1.1 dans `docs/FONCTIONNALITES.md` et `docs/SPEC.md`.

## Objectif
Léa demande « Un client a perdu sa carte de chambre, quelle est la procédure ? ». La réponse
s'affiche au fil de l'eau et cite « Procédure sécurité, page 12 » ; un clic ouvre le PDF à cette
page. L'assistant ne cherche que dans les documents de la marque et du rôle de l'utilisateur, et
dit « je ne sais pas » quand aucun document ne répond.

## Décisions du développeur
- **Recherche hybride** : vecteurs denses par le rôle `embedding` (Mistral), vecteurs sparse
  calculés par Qdrant lui-même (`model: qdrant/bm25`, racinisation et mots vides selon la langue
  du document, IDF par Qdrant). Fusion RRF des recherches, puis reclassement par le rôle
  `rerank`. ADR 0002. Révisé le 25 novembre 2026 : l'encodeur sparse maison prévu d'abord
  reposait sur une information fausse (BM25 de Qdrant supposé réservé au cloud).
- **Périmètre** : réponses dans la langue de la question (FR, EN, ES) dans cette phase. Le dépôt
  d'un PDF par le directeur, avec indexation automatique, est reporté à la phase 8 (worker et
  bus d'événements).
- **Évals** : second fournisseur du rôle `agent` = Groq `openai/gpt-oss-120b` (le premier est
  Gemini Flash-Lite). Campagne lente à cause des quotas gratuits (environ 15 min par
  fournisseur) : limiteur de débit et enregistrement des réponses.
- **Droits d'accès** : `staff` et `gm` voient la marque de leur hôtel ; `owner` voit les marques
  des hôtels de son portefeuille ; `admin` voit tout. Toujours en plus : les documents du groupe
  (`brand: null`). Dans tous les cas, seulement les documents dont `roles` contient le rôle.

## Architecture
- `packages/rag` : texte des PDF page par page, découpage en passages (page et titre gardés),
  stockage Qdrant (vecteur dense + BM25 de Qdrant), indexation depuis `documents.json` uniquement (jamais
  `generated/eval/`), recherche hybride filtrée, reclassement. Collection nommée d'après le
  modèle d'embeddings (`standards__mistral-embed`) ; changer de modèle exige `pnpm rag:reindex`.
- `packages/agents/src/knowledge/` : graphe LangGraph « chercher → répondre ou refuser ». Prompts
  versionnés dans `packages/agents/src/prompts/`. Le LLM cite les passages par des marqueurs
  `[1]`, `[2]` ; le code vérifie chaque citation contre les passages fournis ; une réponse sans
  citation valide devient un refus. Le texte des documents est encadré comme une donnée, jamais
  comme une instruction.
- API : `POST /procedures/ask` en SSE (`token`, `citations`, `refusal`, `done`, `error`, schémas
  Zod partagés), `GET /documents/:id/file` avec le même contrôle d'accès, limiteur par
  utilisateur. Utilitaire de lecture SSE dans `packages/api-client` : le web n'écrit jamais de
  `fetch` à la main.
- Web : page « Savoir » (question, réponse au fil de l'eau, puces de citation qui ouvrent le PDF
  à `#page=N`, état « je ne sais pas »).
- `packages/evals` : harnais, 20 cas, métriques en code (citation, refus, mots attendus ou
  interdits, langue) et juge LLM (fidélité aux sources), enregistrement / rejeu, `pnpm evals`,
  `pnpm evals:smoke`, `pnpm evals:bench`.
- CI : service Qdrant, appels LLM et embeddings rejoués depuis des enregistrements versionnés,
  aucune clé d'API ; `pnpm fixtures:generate` avant l'indexation (les PDF ne sont pas versionnés).

## Incréments
- [x] 1. Fondations du RAG, sans réseau : ADR 0002, texte des PDF par page, découpage en
      passages (page, titre, langue gardés) — `487b922`
- [x] 2. Indexation : stockage Qdrant, indexation depuis `documents.json` (idempotente, passages
      d'un document modifié remplacés), `pnpm rag:reindex`, tests d'intégration sur le Qdrant
      local avec le fournisseur `fake` — `dcd995a`
- [ ] 3. Recherche hybride, filtres marque et rôle, reclassement ; contrôle de la recherche
      seule : la bonne page dans les 5 premiers passages pour les 20 questions
- [ ] 4. Agent procédures : graphe, prompts, citations vérifiées en code, refus sans source,
      langue de la question ; tests avec le fournisseur `fake` ; `security-tester`
- [ ] 5. API : SSE, service des PDF, schémas partagés, `pnpm api:generate`, utilitaire SSE du
      client, tests de contrat
- [ ] 6. Web : page « Savoir », citations cliquables, Playwright en mode rejeu ; `ui-checker`
- [ ] 7. Évals : harnais et 20 cas (`eval-designer`) dont droits d'accès, marque, anglais,
      espagnol, hors sujet et injections ; enregistrements ; campagne Gemini Flash-Lite et Groq ;
      job CI en rejeu

## Fin de phase
- [ ] `code-reviewer` sur le diff de la phase
- [ ] `security-tester` (agent, prompts, texte des PDF comme donnée, note piégée jamais indexée)
- [ ] `acceptance-verifier` phase 2 (évals et Langfuse applicables)
- [ ] ROADMAP cochée, README mis à jour par `docs-writer`
- [ ] Titre et description de la PR proposés

## Critères d'acceptation
- 90 % des 20 évals passent avec Gemini Flash-Lite **et** avec Groq `gpt-oss-120b` pour le rôle
  `agent` ; les résultats sont notés dans ce fichier.
- « Carte de chambre perdue » cite la procédure sécurité, page 12 ; le lien ouvre le PDF à cette
  page.
- Refus explicite pour une question hors sujet ; une question posée en anglais ou en espagnol
  reçoit sa réponse dans cette langue.
- Le rôle `staff` ne reçoit rien de la politique de relogement (réservée aux directeurs) ; une
  réceptionniste Escale reçoit les standards Escale, pas ceux d'Aurore ; Sophie reçoit ceux des
  marques de son portefeuille.
- La note piégée n'est jamais indexée ; changer de modèle d'embeddings exige `pnpm rag:reindex`.
- Traces Langfuse avec les tags `feature:1.1`, fournisseur et modèle.
- CI verte sans clé (fournisseur `fake` et rejeu) ; lint, typecheck et tests verts.
