# ADR 0002 — Recherche hybride du RAG : dense Mistral et BM25 de Qdrant

Statut : accepté. 25 novembre 2026, phase 2.

## Contexte
- L'assistant procédures (1.1) doit retrouver le bon passage parmi 15 PDF fictifs (français
  surtout, un en anglais, un en espagnol) et le citer avec sa page. La ROADMAP demande une
  recherche hybride dans Qdrant (dense + sparse) suivie d'un reclassement.
- La recherche par le sens (dense) retrouve les reformulations ; la recherche par mots-clés
  (sparse) retrouve les termes exacts des procédures (« carte de chambre », « coffre », un numéro
  d'article). Les deux se complètent.
- Contraintes du projet : gratuit d'abord, aucun fournisseur payant dans le chemin critique,
  tests sans clé d'API, hébergement sur une VM ARM64.
- Le rôle `embedding` (ADR 0001) est `mistral:mistral-embed`, 1 024 dimensions, sans repli
  (des vecteurs de deux modèles ne sont pas comparables). Mistral ne fournit pas de vecteurs
  sparse.
- Qdrant local : version 1.20.2 (`docker-compose.yml`). Le modèle `qdrant/bm25` tourne dans le
  serveur Qdrant lui-même (inférence « BM25 », disponible dans la version open source à partir
  de la 1.15.3), avec racinisation et mots vides par langue (`language` : `french`,
  `english`, `spanish`…). Vérifié dans la documentation de Qdrant et de son client JS.

## Décision
1. **Une collection par modèle d'embeddings**, nommée d'après lui
   (`standards__mistral-embed`), avec deux vecteurs nommés :
   - `dense` : 1 024 dimensions, distance cosinus, calculé par `getEmbeddings()` ;
   - `bm25` : vecteur sparse avec `modifier: idf`, calculé par Qdrant (`model: qdrant/bm25`).
2. **Indexation** (`packages/rag`) : chaque passage est envoyé avec son vecteur dense et, pour
   `bm25`, un objet `Document` (`text`, `model: qdrant/bm25`, `options.language` = la langue
   du document d'après `documents.json`). Seuls les documents listés dans `documents.json` sont
   indexés.
3. **Requête** : une recherche dense et une recherche `bm25` par langue présente dans la
   collection (français, anglais, espagnol), chacune avec la même `options.language` qu'à
   l'indexation, toutes filtrées par marque et par rôle ; fusion RRF par l'API Query de Qdrant
   (`prefetch` + `query: { fusion: 'rrf' }`).
4. **Reclassement** des meilleurs passages fusionnés par le rôle `rerank` (`getReranker()`,
   Gemini Flash-Lite dans le profil `free`, `LLM_RERANK=none` pour le désactiver).
5. **Version minimale de Qdrant** : 1.15.3. `docker-compose.yml` et l'image de production
   restent sur une version explicite au moins égale ; la CI démarre un service Qdrant de la même
   version.
6. Changer de modèle d'embeddings ou d'options BM25 change la collection et exige
   `pnpm rag:reindex`, jamais une réindexation silencieuse (ADR 0001, point 8).

## Alternatives envisagées
- **Encodeur sparse maison en TypeScript** (casse, accents, apostrophe `’`, mots vides,
  hachage FNV-1a, IDF par Qdrant) : entièrement testable sans Qdrant et indépendant de la version
  du serveur, mais sans racinisation (« cartes » ne trouve pas « carte ») sauf à ajouter une
  bibliothèque Snowball, et plus de code à maintenir. Retenue d'abord dans le plan de la phase 2
  sur la base d'une information fausse (« BM25 de Qdrant réservé au cloud »), puis écartée.
- **Encodeur sparse appris local** (SPLADE ou BM42 avec transformers.js) : meilleur sur les
  synonymes, mais modèle à télécharger, indexation plus lente, dépendances lourdes sur ARM64.
- **Recherche dense seule + filtre plein texte** : plus simple, mais ce n'est plus une recherche
  hybride, et les termes exacts des procédures sont moins bien retrouvés.

## Conséquences
- + Gratuit, sans fournisseur supplémentaire : le sparse est calculé par notre propre Qdrant.
- + Racinisation et mots vides par langue sans code à nous ; le code de `packages/rag` se limite
  à découper, appeler et filtrer.
- + La langue de chaque document est déjà connue (`documents.json`) : l'indexation choisit les
  bonnes règles sans détection.
- − La partie sparse ne se teste qu'avec un Qdrant : les tests unitaires utilisent le fournisseur
  `fake` pour le dense et un Qdrant local ou de CI pour le reste. Contenu par le service Qdrant
  déjà prévu en CI et par des tests d'intégration ignorés sans Qdrant, comme ceux de
  `packages/db`.
- − Une question en anglais ne trouve pas, par mots-clés, un passage français : c'est la
  recherche dense, multilingue, qui couvre ce cas ; à vérifier par les évals en anglais et en
  espagnol (non mesuré).
- − Dépendance à une fonction du serveur Qdrant (≥ 1.15.3) : version figée dans
  `docker-compose.yml`, vérifiée au démarrage de l'indexation (erreur claire si trop ancienne).
- − Qualité de la fusion et du reclassement non mesurée à ce stade : le contrôle de la recherche
  seule (incrément 3) et les 20 évals (incrément 7) la mesureront.
