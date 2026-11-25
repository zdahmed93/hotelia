# Outillage Claude Code — backlog

Améliorations du kit Claude Code du dépôt (`CLAUDE.md`, `.claude/`, `.mcp.json`). Une lettre par
amélioration, la priorité entre crochets ; on coche quand c'est commité.

- **Fait** : A–I, M et X — commit `776ea46` (`chore(claude): add guard, lint and test hooks,
  slim CLAUDE.md context, track phase plans`).
- [x] **K** [phase 1] Commandes `.claude/commands/` converties en skills `.claude/skills/` :
      `/phase` jamais lancé par le modèle, `/preflight` avec `git status` injecté, `/review`
      renommé `/relecture` (ne masque plus la commande intégrée).
- [x] **S** [phase 1] Skill `/write-adr` : ADR au format de l'ADR 0001, numérotation automatique.
- [ ] **J** [phase 1] Règles par chemin dans `.claude/rules/` (web, mobile, api, llm, db,
      fixtures) ; `CLAUDE.md` sous 200 lignes.
- [ ] **L** [phase 1] `/security-review` à l'étape « revues » de `/phase`, avant la PR.
- [ ] **O** [phase 1] `memory: project` pour `mobile-expo-specialist` et `llm-platform-engineer`.
- [ ] **P** [phase 1] Épingler les versions des serveurs MCP dans `.mcp.json`.
- [ ] **Q** [phase 1] `/doctor` prompt-audit après l'allègement du `CLAUDE.md` (après J).
- [ ] **N** [phase 2] TDD en deux temps, pour la logique métier seulement : tests qui échouent,
      arrêt pour validation, puis implémentation.
- [ ] **T** [phase 2+] Skills `add-endpoint`, `add-agent`, `change-prompt`, `add-screen`, créés à
      partir du premier exemple réel de chacun.
- [ ] **R** [optionnel] Barre de statut : branche, % de contexte, quota.
- [ ] **U** [plus tard] Sandboxing avec liste blanche réseau.
- [ ] **V** [plus tard] Worktrees créés par le développeur (`git worktree add`).
- [ ] **W** [optionnel, payant] Claude dans la CI.
