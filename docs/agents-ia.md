# Travailler sur Hotelia avec d'autres agents de code

Claude Code reste l'outil principal du projet, mais le dépôt peut aussi être utilisé avec
**Codex** (OpenAI), **Antigravity** (Google) et **Mistral Vibe**. Ce guide dit ce que chaque
outil lit, où déclarer les serveurs MCP utiles (Context7, Playwright) et comment le régler pour
qu'il **ne commite jamais** et **ne lise pas `.env`**. Vérifié dans la documentation officielle de
chaque outil le 25 novembre 2026 ; ces outils évoluent vite, revérifier en cas de doute.

## Ce qui est commun à tous les agents
| Fichier | Rôle | Lu par |
|---|---|---|
| `.specify/memory/constitution.md` | constitution Spec Kit : principes non négociables, contraintes, méthode, gouvernance (prime sur le reste) | tous les agents, via `AGENTS.md` et les skills `speckit-*` |
| `AGENTS.md` | consignes de travail (stack, structure, commandes, façon de travailler), renvoie à la constitution | Codex, Antigravity, Vibe ; Claude Code via `@AGENTS.md` dans `CLAUDE.md` |
| `CLAUDE.md` | ce qui est propre à Claude Code (permissions, hooks, sous-agents, skills, MCP) | Claude Code |
| `.agents/skills/*/SKILL.md` | skills Spec Kit `speckit-*` (générés) et procédures `preflight`, `relecture`, `eval`, `graphify` | Codex, Antigravity, Vibe (dossier de confiance) ; Claude Code via le lien `.claude/skills` |
| `.vibe/skills/speckit-*` | skills Spec Kit générés pour Vibe | Vibe |
| `.specify/` | modèles, scripts et configuration de Spec Kit (`specify`) | tous les agents, par les skills `speckit-*` |
| `specs/NNN-<nom>/` | une spec par fonctionnalité : `spec.md`, `plan.md`, `research.md`, `contracts/`, `tasks.md` | tous les agents |
| `.agents/rules/hotelia.md` | rappel toujours actif qui renvoie à `AGENTS.md` | Antigravity |
| `lefthook.yml` | pre-commit : Prettier, ESLint, typecheck, refus d'un `.env` ou d'une clé d'API, taille de `AGENTS.md` | tout le monde (installé par `pnpm install`) |
| `.agents/skills/graphify/`, `graphify-out/` | skill et graphe du code (Graphify) | tous les agents |

- **Taille de `AGENTS.md`** : Antigravity tronque un fichier de règles au-delà de 24 000 octets et
  Codex lit 32 Kio par défaut. Le pre-commit refuse un `AGENTS.md` de plus de 24 000 octets : les
  détails vont dans `docs/`.
- **Skills** : les skills maison citent des sous-agents de Claude Code (`code-reviewer`, `eval-designer`…) et
  des commandes `!` que seul Claude Code exécute. Un autre agent fait ces étapes lui-même.
- **Le pre-commit ne remplace pas les réglages ci-dessous** : il vérifie un commit, il n'empêche pas
  un agent de commiter. C'est la configuration de chaque outil qui l'en empêche.

## Spec Kit : méthode de travail
Installé le 17 décembre 2026 (Spec Kit 1.4.8, https://github.com/github/spec-kit). Toute
fonctionnalité suit `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks`
→ `/speckit-analyze` → `/speckit-implement` (constitution, « Méthode de travail »).
- **Installer la CLI** (une fois par machine) : `uv tool install specify-cli --from
  git+https://github.com/github/spec-kit.git@vX.Y.Z` (tag d'une version publiée). Mise à jour :
  même commande avec `--force` et le nouveau tag, puis `specify integration upgrade --force`
  pour régénérer les skills ; relire le diff avant de le commiter.
- **Intégrations installées** : `claude` (par défaut : skills dans `.claude/skills`, donc dans
  `.agents/skills/` par le lien symbolique) et `vibe` (`.vibe/skills/`). Codex et Antigravity
  lisent les mêmes skills dans `.agents/skills/` sans intégration propre. Scripts en bash
  (`--script sh`).
- **Extension git non installée**, volontairement : elle créerait des branches et des commits.
  On travaille sur `main` et c'est le développeur qui commite. La spec active est pointée par
  `.specify/feature.json` (local, non versionné) ou par `SPECIFY_FEATURE_DIRECTORY`.
- **Fichiers générés** : `.specify/` (hors `memory/constitution.md`) et les skills `speckit-*` ne
  se retouchent pas à la main ; ils sont exclus de Prettier (`.prettierignore`). Pour adapter un
  modèle, passer par les surcharges de Spec Kit (`.specify/templates/overrides/`).
- **Vibe** lit à la fois `.agents/skills/` et `.vibe/skills/` : chaque skill `speckit-*` y est
  en double, avec le même nom. Vérifier avec `/` dans une session Vibe qu'une seule entrée
  apparaît par commande ; sinon, ajouter `disabled_skills` dans `.vibe/config.toml`.

## Graphify : graphe du code
Installé le 27 novembre 2026 (graphify 0.9.121, https://docs.graphify.com). Il transforme le code en
graphe (fonctions, imports, appels, communautés) pour que l'agent trouve les bons fichiers sans tout
relire.
- **Installer la CLI** (une fois par machine) : `uv tool install graphifyy` (deux « y » : les autres
  paquets `graphify*` de PyPI n'ont rien à voir). Mise à jour : `uv tool upgrade graphifyy`, puis
  `graphify install --platform agents --project` pour rafraîchir le skill.
- **Skill** : `.agents/skills/graphify/` (fichier tiers régénéré par la commande ci-dessus, ne pas
  le retoucher à la main), vu par tous les agents.
- **Graphe** : `graphify update .` construit le graphe du **code seul** (tree-sitter, sans LLM, sans
  clé, sans réseau, environ 5 s). Le hook `post-commit` de lefthook le relance après chaque commit.
  `graphify-out/` **n'est pas versionné** (le rapport porte le hash du commit, il serait toujours en
  retard d'un commit, et `graph.json` fait 2 Mo) : après un clone, le construire avec
  `GRAPHIFY_BACKEND=none graphify update .`.
- **Interroger** : `graphify query "…"`, `graphify explain "PassageStore"`, `graphify path "A" "B"`.
- **Pas de passage LLM** sur `docs/` et les PDF (choix du 27 novembre 2026) : `/graphify .` dans un
  assistant le ferait avec le modèle de cet assistant, ou avec Gemini si `GEMINI_API_KEY` ou
  `GOOGLE_API_KEY` est exporté dans le terminal (quota du projet consommé). Garder
  `GRAPHIFY_BACKEND=none` pour les commandes lancées à la main.
- **Non installés volontairement** : `graphify hook install` (il écrirait dans `.git/hooks`, géré par
  lefthook), `graphify claude install` (hooks `PreToolUse` dans `.claude/settings.json` et section
  dans `CLAUDE.md`), la section `AGENTS.md` de `--platform codex` (elle ferait dépasser la limite de
  24 000 octets : une ligne écrite à la main la remplace).
- **Fichiers ignorés par Graphify** : `.gitignore` est respecté, `.env` et `.envrc` ne sont jamais
  lus, `node_modules` et les dossiers de build sont exclus.

## Codex (CLI)
- **Lancer** : `codex` à la racine du dépôt.
- **Fichiers lus** : `AGENTS.md` (de la racine du dépôt jusqu'au dossier courant ; limite
  `project_doc_max_bytes`, 32 Kio par défaut), skills de `.agents/skills` (les liens symboliques
  sont suivis). Un `.codex/config.toml` de projet n'est lu que si le projet est déclaré de
  confiance (`projects.<chemin>.trust_level = "trusted"`).
- **MCP**, dans `~/.codex/config.toml` :
  ```toml
  [mcp_servers.context7]
  command = "npx"
  args = ["-y", "@upstash/context7-mcp"]

  [mcp_servers.playwright]
  command = "npx"
  args = ["@playwright/mcp@latest"]
  ```
- **Approbations**, dans `~/.codex/config.toml` : `approval_policy = "on-request"` et
  `sandbox_mode = "workspace-write"` (jamais `danger-full-access`, jamais `approval_policy =
  "never"` en interactif).
- **Ne jamais commiter** : règles de commandes (fonction expérimentale) dans
  `~/.codex/rules/default.rules` :
  ```python
  prefix_rule(
      pattern = ["git", ["add", "commit", "push", "merge", "rebase", "reset", "checkout",
                         "switch", "restore", "stash", "tag", "-C", "-c"]],
      decision = "forbidden",
      justification = "Hotelia: the developer commits, never the agent (AGENTS.md)",
  )
  prefix_rule(pattern = ["gh", "pr"], decision = "forbidden")
  ```
  Vérifier : `codex execpolicy check --pretty --rules ~/.codex/rules/default.rules -- git commit -m x`.
- **Ne pas lire `.env`** : la référence de configuration décrit des profils de permissions
  (`[permissions.<nom>.filesystem]`, valeur `"deny"` sur un chemin ou un motif, profil choisi par
  `default_permissions`, incompatible avec `sandbox_mode`). La syntaxe exacte est à reprendre de
  la référence officielle avant usage ; à défaut, la règle de `AGENTS.md` et l'approbation
  `on-request` restent les garde-fous.

## Antigravity (application et CLI)
- **Lancer** : ouvrir le dossier du dépôt comme espace de travail (application) ou `agy` à la
  racine (CLI).
- **Fichiers lus** : `AGENTS.md` (toujours actif, sans en-tête), les fichiers de
  `.agents/rules/` (premier niveau seulement, chacun doit commencer par un en-tête YAML avec
  `trigger: always_on`, `model_decision`, `glob` ou `manual`, sinon il est ignoré sans
  avertissement), les skills de `.agents/skills/`. Budget : 24 000 octets par fichier de règles,
  20 000 tokens pour l'ensemble des règles toujours actives.
- **MCP** : `~/.gemini/config/mcp_config.json` (global, recommandé : rien à commiter) ou
  `.agents/mcp_config.json` (espace de travail) :
  ```json
  {
    "mcpServers": {
      "context7": { "command": "npx", "args": ["-y", "@upstash/context7-mcp"] },
      "playwright": { "command": "npx", "args": ["@playwright/mcp@latest"] }
    }
  }
  ```
  Les outils MCP sont en mode « Ask » par défaut.
- **Approbations** : préréglage **Request Review** (Settings > General > Global Permissions >
  Permission Preset, ou par projet dans Settings > Projects) ; jamais **Turbo**. CLI : dans
  `~/.gemini/antigravity-cli/settings.json`, `"agentMode": "default"` (revue des modifications de
  fichiers) et `"toolPermission": "request-review"`.
- **Ne jamais commiter** : en Request Review, chaque commande du terminal est soumise à
  validation : refuser toute commande git d'écriture. Les listes d'autorisation et de refus des
  commandes sont décrites dans la page « Permissions » de la documentation d'Antigravity : y
  ajouter `git commit`, `git push` et les autres commandes git d'écriture.
- **Ne pas lire `.env`** : aucun réglage documenté n'interdit la lecture d'un fichier précis
  dans l'espace de travail. Garde-fous : la règle de `AGENTS.md` (rappelée par
  `.agents/rules/hotelia.md`) et la revue de chaque action.

## Mistral Vibe (CLI, extension VS Code, autres éditeurs)
Vérifié avec Vibe 3.1.5 le 26 novembre 2026 (documentation : https://docs.mistral.ai/vibe/code).
- **Installer** : `curl -LsSf https://mistral.ai/vibe/install.sh | bash` (installe `vibe` et
  `vibe-acp` via uv) ou `uv tool install --python 3.14 mistral-vibe` ; mise à jour : `vibe update`.
  **Extension VS Code** : « Mistral Vibe for VS Code » (`mistralai.mistral-vibe-code`), qui embarque
  son propre agent. **JetBrains, Zed, Xcode** : par ACP, avec la commande `vibe-acp`. La CLI,
  l'extension et ACP partagent la même configuration `~/.vibe/`.
- **Lancer** : `vibe` à la racine du dépôt. **Déclarer le dépôt de confiance** au premier lancement
  (ou `/trusted-folders`, enregistré dans `~/.vibe/trusted_folders.toml`). Sans cela, Vibe ne lit ni
  `AGENTS.md`, ni `.agents/skills/`, ni `.vibe/config.toml` ; `vibe --trust` ne vaut que pour un
  lancement.
- **Fichiers lus** (dossier de confiance) : `AGENTS.md`, du dossier courant jusqu'à la racine de
  confiance (le plus proche gagne) ; skills de `./.agents/skills/` et de `./.vibe/skills/`.
  Configuration : `~/.vibe/config.toml`, puis
  `.vibe/config.toml` du projet ; `vibe config schema` donne toutes les clés.
- **Clé Mistral séparée** : créer une clé dédiée à Vibe (« Code > Vibe CLI » sur Le Chat ou dans la
  console), saisie par `vibe --setup` : elle est rangée dans le trousseau macOS, ou dans
  `~/.vibe/.env` sans trousseau. **Jamais** celle du `.env` du projet. Ordre de lecture : variable
  `MISTRAL_API_KEY` exportée dans le terminal, puis `~/.vibe/.env`, puis le trousseau. Une clé
  exportée passe donc avant celle de Vibe. Une clé à part se révoque sans couper l'application.
  L'usage de Vibe est décompté dans l'offre Mistral du compte, partagée avec l'API ; le paiement à
  l'usage reste désactivé.
- **MCP**, dans `~/.vibe/config.toml` (ou `vibe mcp add`) :
  ```toml
  [[mcp_servers]]
  name = "context7"
  transport = "stdio"
  command = "npx"
  args = ["-y", "@upstash/context7-mcp"]

  [[mcp_servers]]
  name = "playwright"
  transport = "stdio"
  command = "npx"
  args = ["@playwright/mcp@latest"]
  ```
- **Approbations** : politique par défaut `accept-edits` (modifications de fichiers acceptées,
  commandes du terminal soumises à validation). **Testé** : en `auto-approve` (`--yolo`), les listes
  de refus ci-dessous **ne bloquent plus rien** (lecture de `.env` acceptée). Désactiver ce mode :
  `enable_auto_approve = false` en tête de `~/.vibe/config.toml`. `smart-approve` est un
  classifieur, pas un bac à sable.
- **Ne jamais commiter et ne pas lire `.env`**, dans `~/.vibe/config.toml` (testé en
  `accept-edits` : `git commit` et la lecture de `.env` sont refusés) :
  ```toml
  enable_auto_approve = false

  [tools.bash]
  # Préfixes de commandes ; une liste remplace celle par défaut.
  denylist = ["git add", "git commit", "git push", "git merge", "git rebase", "git reset",
              "git checkout", "git switch", "git restore", "git stash", "git tag", "git -C",
              "git -c", "gh pr"]
  sensitive_file_patterns = ["**/.env", "**/.env.*", "**/.envrc"]

  [tools.read_file]
  denylist = ["**/.env", "**/.env.local", "**/.env.development", "**/.env.production",
              "**/.env.test", "**/.env.backup", "**/.envrc"]

  [tools.edit]
  denylist = ["**/.env", "**/.env.local", "**/.env.development", "**/.env.production",
              "**/.env.test", "**/.env.backup", "**/.envrc"]
  ```
  Seule `denylist` bloque ; `sensitive_file_patterns` ne fait que demander. Une commande déjà dans
  `[tools.bash] allowlist` (`cat`, `node`…) part sans validation : n'y mettre que des commandes qui
  ne lisent pas de fichier arbitraire. Un script lancé par l'agent peut toujours lire un fichier :
  pour un blocage strict, utiliser un bac à sable. `.env.example` reste lisible.
