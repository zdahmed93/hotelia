---
trigger: always_on
description: Règles du projet Hotelia, définies dans la constitution et AGENTS.md
---

Avant toute tâche, lis et suis la constitution `.specify/memory/constitution.md` (elle prime sur
tout le reste), puis `AGENTS.md` à la racine du dépôt (stack, structure, commandes, façon de
travailler, erreurs fréquentes).

Rappels essentiels :
- Méthode Spec Kit : une fonctionnalité = une spec dans `specs/NNN-<nom>/`, via les skills
  `speckit-*` (specify, clarify, plan, tasks, analyze, implement).
- On travaille sur `main`. Ne commite jamais et n'exécute aucune commande git d'écriture : à
  chaque tâche ou groupe de tâches stable, propose la liste des fichiers modifiés et un message
  de commit ; le développeur commite.
- Ne lis ni ne modifie jamais `.env` ; `.env.example` documente les variables.
- Procédures du projet : `.agents/skills/` ; réglages d'Antigravity : `docs/agents-ia.md`.
