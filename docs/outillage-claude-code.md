# Outillage Claude Code — backlog

Améliorations du kit Claude Code du dépôt (`CLAUDE.md`, `.claude/`, `.mcp.json`). Une lettre par
amélioration, l'échéance entre crochets ; on coche quand c'est commité.

- **Fait** : A–I, M et X — commit `776ea46` (`chore(claude): add guard, lint and test hooks,
  slim CLAUDE.md context, track phase plans`).
- [x] **K** Commandes `.claude/commands/` converties en skills `.claude/skills/` : `/preflight`
      avec `git status` injecté, `/review` renommé `/relecture` (ne masque plus la commande
      intégrée).
- [x] **S** Skill `/write-adr`. **Retiré le 2026-12-17** avec le skill `/phase` : passage à Spec
      Kit (skills `speckit-*`), décisions dans la constitution et les `research.md`.
- [x] **Y** Spec Kit installé (Claude Code et Mistral Vibe), hook SessionStart qui réinjecte la
      spec active et ses tâches ouvertes, sous-agents alignés sur la constitution.
- [ ] **J** [avant 002] Règles par chemin dans `.claude/rules/` (web, mobile, services, llm, db,
      fixtures) ; `CLAUDE.md` sous 200 lignes.
- [ ] **L** [avant 002] `/security-review` dans les tâches de clôture de chaque spec.
- [ ] **O** [avant 002] `memory: project` pour `mobile-expo-specialist` et `llm-platform-engineer`.
- [ ] **P** [avant 002] Épingler les versions des serveurs MCP dans `.mcp.json`.
- [ ] **Q** [après J] `/doctor` prompt-audit après l'allègement du `CLAUDE.md`.
- [ ] **N** [001] TDD en deux temps, pour la logique métier seulement : tests qui échouent,
      arrêt pour validation, puis implémentation.
- [ ] **T** [002+] Skills `add-service`, `add-endpoint`, `add-event`, `add-agent`,
      `change-prompt`, `add-screen`, créés à partir du premier exemple réel de chacun.
- [ ] **Z** [001] Préréglage Spec Kit (`.specify/templates/overrides/`) pour que `plan.md` et
      `tasks.md` reprennent d'office les principes de la constitution (services, événements,
      évals, tâches de clôture).
- [ ] **R** [optionnel] Barre de statut : spec active, % de contexte, quota.
- [ ] **U** [plus tard] Sandboxing avec liste blanche réseau.
- [ ] **V** [plus tard] Worktrees créés par le développeur (`git worktree add`).
- [ ] **W** [optionnel, payant] Claude dans la CI.
