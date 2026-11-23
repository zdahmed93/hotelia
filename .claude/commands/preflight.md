---
description: Contrôle préalable (environnement, outils, cohérence du kit) avant une phase ou une démo, sans rien modifier
argument-hint: [numéro de la phase à venir]
---

Fais un contrôle préalable, sans créer ni modifier aucun fichier, et sans lire le fichier `.env`.

1. Liste les sous-agents de `.claude/agents/` et les commandes de `.claude/commands/`, avec leur rôle en une ligne.
2. Vérifie l'environnement : versions de node, pnpm et git ; état de Docker (`docker info`) et des conteneurs du projet s'ils existent (`docker compose ps`) ; authentification GitHub (`gh auth status`) ; branche git actuelle et fichiers non commités.
3. Si le projet a déjà du code : lance `pnpm llm:check` et indique les fournisseurs indisponibles ou proches de leur quota.
4. Relis `CLAUDE.md`, les documents de `docs/` et, si un numéro est donné, la phase $ARGUMENTS de `docs/ROADMAP.md` ; signale les incohérences, les ambiguïtés ou ce qui pourrait bloquer cette phase.

Termine par une liste « prêt / à corriger », avec pour chaque point à corriger la commande ou l'action exacte.