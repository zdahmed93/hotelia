---
name: preflight
description: Contrôle préalable (environnement, outils, cohérence du kit) avant une phase ou une démo, sans rien modifier
argument-hint: [numéro de la phase à venir]
---

Fais un contrôle préalable, sans créer ni modifier aucun fichier, et sans lire le fichier `.env`.

État git au lancement (branche et fichiers non commités, déjà relevé : ne relance pas la commande) :

```
!`git status`
```

1. Liste les sous-agents de `.claude/agents/` et les skills de `.agents/skills/` (lien `.claude/skills`), avec leur rôle en une ligne.
2. Vérifie l'environnement : versions de node, pnpm et git ; état de Docker (`docker info`) et des conteneurs du projet s'ils existent (`docker compose ps`) ; authentification GitHub (`gh auth status`) ; branche git actuelle et fichiers non commités, d'après l'état git ci-dessus.
3. Vérifie les hooks déclarés dans `.claude/settings.json` : `jq` disponible, scripts de `.claude/hooks/` présents et exécutables (`ls -l .claude/hooks`), et `guard-git.sh` qui laisse passer la lecture (`echo '{"tool_input":{"command":"git status"}}' | .claude/hooks/guard-git.sh; echo $?` doit donner 0). Ne tape pas de commande d'écriture git pour tester le blocage : le hook actif bloquerait la commande de test elle-même ; pour les cas bloquants, passe par un fichier de cas lu par un script (le texte de la commande ne doit pas contenir le motif).
4. Si le projet a déjà du code : lance `pnpm llm:check` et indique les fournisseurs indisponibles ou proches de leur quota.
5. Relis `AGENTS.md`, `CLAUDE.md` et, si un numéro est donné, la phase $ARGUMENTS de `docs/ROADMAP.md`, son plan `docs/phases/phase-NN.md` s'il existe, la fin de `docs/journal.md`, puis les autres documents de `docs/` utiles à cette phase ; signale les incohérences, les ambiguïtés ou ce qui pourrait bloquer cette phase.

Termine par une liste « prêt / à corriger », avec pour chaque point à corriger la commande ou l'action exacte.
