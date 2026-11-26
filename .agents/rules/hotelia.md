---
trigger: always_on
description: Règles du projet Hotelia, définies dans AGENTS.md
---

Avant toute tâche, lis et suis `AGENTS.md` à la racine du dépôt : c'est la référence du projet
(règles non négociables, stack, structure, commandes, façon de travailler, erreurs fréquentes).

Rappels essentiels :
- Ne commite jamais et n'exécute aucune commande git d'écriture : à chaque incrément stable,
  propose la liste des fichiers modifiés et un message de commit ; le développeur commite.
- Ne lis ni ne modifie jamais `.env` ; `.env.example` documente les variables.
- Procédures du projet : `.agents/skills/` ; réglages d'Antigravity : `docs/agents-ia.md`.
