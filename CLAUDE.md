@AGENTS.md

# Spécifique à Claude Code
Les règles du projet sont dans `AGENTS.md` (importé ci-dessus) ; ce fichier ne garde que ce qui
est propre à Claude Code.

## Permissions
- Les commandes git d'écriture (`git add`, `commit`, `push`, `merge`, `rebase`, `reset`,
  `checkout`, `switch`, `restore`, `stash`, `tag`, `gh pr`, sous toutes leurs formes) sont
  bloquées par `.claude/settings.json` et par le hook `.claude/hooks/guard-git.sh`.
- Lecture et écriture de `.env` refusées par `.claude/settings.json` ; fichiers générés
  (`pnpm-lock.yaml`, migrations, client API généré, `packages/fixtures/generated/`) refusés en
  écriture. `pnpm add`, `pnpm remove`, `pnpm update`, `pnpm dlx` et `docker compose down`
  demandent une confirmation.

## Hooks (`.claude/hooks/`, déclarés dans `.claude/settings.json`)
- Formatage Prettier + ESLint après chaque écriture de fichier ; typecheck + `vitest related` sur
  les fichiers modifiés avant la fin d'une réponse (le hook Stop renvoie l'erreur : la corriger,
  ne jamais la contourner) ; blocage des commandes git d'écriture.
- SessionStart : réinjecte la branche, les fichiers non commités, la phase en cours et la fin du
  journal.

- **Hygiène du contexte** : après chaque incrément commité, le développeur fait `/clear` ; le hook
  SessionStart réinjecte la branche, les fichiers non commités, la phase en cours et la fin du
  journal. `/context` si la session s'allonge ; `/compact <consigne>` plutôt qu'une compaction
  automatique en plein incrément.

## Sous-agents (`.claude/agents/`)
| Sous-agent | Quand l'utiliser | Modifie le code ? |
|---|---|---|
| `llm-platform-engineer` | tout ce qui touche `packages/llm` (fournisseurs, profils, bascule, quotas, cache, routage, enregistrement / rejeu) | oui |
| `mobile-expo-specialist` | tout ce qui touche `apps/mobile` (écrans, Expo Go sur iPhone, push, caméra, audio, hors ligne, Metro) | oui |
| `eval-designer` | évals d'un agent ou d'un prompt (skill `/eval`) | oui (`packages/evals`) |
| `code-reviewer` | avant chaque commit important (skill `/relecture`) | non |
| `security-tester` | après un agent, un prompt, un outil MCP ou une entrée externe | non |
| `ui-checker` | après un écran web, via Playwright (l'app doit tourner) | non |
| `acceptance-verifier` | fin de chaque phase, avec son numéro | non |
| `docs-writer` | README bilingue, ADR, schémas, fin de phase et phase 15 | oui (docs) |

Skills (`.claude/skills/`, lien symbolique vers `.agents/skills/`, partagé avec les autres
agents) : `/phase N` enchaîne ces sous-agents dans le bon ordre (lancé par
le développeur seulement) ; `/preflight N` vérifie l'environnement et la cohérence du kit avant
une phase, sans rien modifier ; `/relecture` relit avant un commit (le nom évite de masquer
`/review` intégré) ; `/eval <fonctionnalité>` ; `/write-adr <sujet>` rédige un ADR numéroté.
Backlog de l'outillage : `docs/outillage-claude-code.md`.

## Serveurs MCP pour le développement (`.mcp.json`)
Context7 et Playwright (voir « Outils recommandés » dans `AGENTS.md`) sont déclarés dans
`.mcp.json` et activés dans `.claude/settings.json`. Le sous-agent `ui-checker` utilise Playwright.

## Erreurs fréquentes propres à Claude Code
- `/rewind` n'annule que les modifications faites par les outils d'édition de la session
  principale : ni Bash (générateurs, `pnpm …`, formatage des hooks), ni les sous-agents.

# Compact instructions
Lors d'une compaction, garde : la phase et l'incrément en cours, les fichiers modifiés non
commités, les décisions validées par le développeur, les commandes de vérification et leur dernier
résultat, le message de commit proposé s'il n'est pas encore commité. Laisse de côté les sorties
complètes de commandes et le contenu des fichiers déjà relus.
