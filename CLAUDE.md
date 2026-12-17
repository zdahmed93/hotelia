@AGENTS.md

# Spécifique à Claude Code
La constitution (`.specify/memory/constitution.md`) prime sur tout ; les consignes de travail
sont dans `AGENTS.md` (importé ci-dessus) ; ce fichier ne garde que ce qui est propre à Claude
Code.

## Permissions
- Les commandes git d'écriture (`git add`, `commit`, `push`, `merge`, `rebase`, `reset`,
  `checkout`, `switch`, `restore`, `stash`, `tag`, `rm`, `gh pr`, sous toutes leurs formes) sont
  bloquées par `.claude/settings.json` et par le hook `.claude/hooks/guard-git.sh`.
- Lecture et écriture de `.env` refusées par `.claude/settings.json` ; fichiers générés
  (`pnpm-lock.yaml`, migrations, client API généré, `packages/fixtures/generated/`) refusés en
  écriture. `cdk deploy` est refusé : seul le développeur déploie. `pnpm add`, `pnpm remove`,
  `pnpm update`, `pnpm dlx` et `docker compose down` demandent une confirmation.

## Hooks (`.claude/hooks/`, déclarés dans `.claude/settings.json`)
- Formatage Prettier + ESLint après chaque écriture de fichier ; typecheck + `vitest related` sur
  les fichiers modifiés avant la fin d'une réponse (le hook Stop renvoie l'erreur : la corriger,
  ne jamais la contourner) ; blocage des commandes git d'écriture.
- SessionStart : réinjecte la branche, les derniers commits, les fichiers non commités, la spec
  active (`.specify/feature.json`, sinon la dernière spec avec des tâches ouvertes) et ses
  prochaines tâches.

- **Hygiène du contexte** : après chaque tâche ou groupe de tâches commité, le développeur fait
  `/clear` ; le hook SessionStart réinjecte l'état. `/context` si la session s'allonge ;
  `/compact <consigne>` plutôt qu'une compaction automatique en pleine tâche.

## Skills
- **Spec Kit** (générés, ne pas retoucher) : `/speckit-specify`, `/speckit-clarify`,
  `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-checklist`,
  `/speckit-implement`, `/speckit-converge`, `/speckit-constitution`.
- **Maison** (`.claude/skills/`, lien symbolique vers `.agents/skills/`, partagé avec les autres
  agents) : `/preflight [NNN]` vérifie l'environnement et la cohérence du kit avant une spec,
  sans rien modifier ; `/relecture` relit avant un commit (le nom évite de masquer `/review`
  intégré) ; `/eval <fonctionnalité>` ; `/graphify`.
- Backlog de l'outillage : `docs/outillage-claude-code.md`.

## Sous-agents (`.claude/agents/`)
| Sous-agent | Quand l'utiliser | Modifie le code ? |
|---|---|---|
| `llm-platform-engineer` | tout ce qui touche `packages/llm` et `llm-gateway` (modèles Bedrock par rôle, bascule, quotas, cache, routage, enregistrement / rejeu, traces) | oui |
| `mobile-expo-specialist` | tout ce qui touche `apps/mobile` (écrans, Expo Go sur iPhone, push, caméra, audio, hors ligne, Metro) | oui |
| `eval-designer` | évals d'un agent ou d'un prompt (skill `/eval`) | oui (`packages/evals`) |
| `code-reviewer` | avant chaque commit important (skill `/relecture`) ; vérifie la constitution | non |
| `security-tester` | après un agent, un prompt, un outil MCP, un événement ou une entrée externe | non |
| `ui-checker` | après un écran web, via Playwright (l'app doit tourner) | non |
| `acceptance-verifier` | fin de chaque spec, avec son numéro (`001`) | non |
| `docs-writer` | README bilingue, schémas, guides, fin de spec et spec « Vitrine » | oui (docs) |

Pendant `/speckit-implement`, délègue : `packages/llm` et `llm-gateway` →
`llm-platform-engineer` ; `apps/mobile` → `mobile-expo-specialist` ; évals → `eval-designer`.
Tâches de clôture d'une spec : `/relecture` (avec `security-tester` si besoin), `ui-checker`
si des écrans web ont changé, `acceptance-verifier NNN` jusqu'à « ready », puis `docs-writer`.

## Serveurs MCP pour le développement (`.mcp.json`)
Context7 et Playwright (voir « Outils recommandés » dans `AGENTS.md`) sont déclarés dans
`.mcp.json` et activés dans `.claude/settings.json`. Le sous-agent `ui-checker` utilise Playwright.

## Erreurs fréquentes propres à Claude Code
- `/rewind` n'annule que les modifications faites par les outils d'édition de la session
  principale : ni Bash (générateurs, `pnpm …`, `specify …`, formatage des hooks), ni les
  sous-agents.

# Compact instructions
Lors d'une compaction, garde : la spec active et la tâche en cours, les fichiers modifiés non
commités, les décisions validées par le développeur, les commandes de vérification et leur dernier
résultat, le message de commit proposé s'il n'est pas encore commité. Laisse de côté les sorties
complètes de commandes et le contenu des fichiers déjà relus.
