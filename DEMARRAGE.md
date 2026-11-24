# Démarrer le projet avec Claude Code — guide pas à pas

Coût : **0 €**. Le détail de chaque offre gratuite et de ses limites est dans
[`docs/GRATUITE.md`](docs/GRATUITE.md). Compte environ 1 h pour les étapes 1 à 5.

---

## Étape 1 — Installer les outils sur ton PC (≈ 30 min)

| Outil | Lien | Vérifier dans un terminal |
|---|---|---|
| Node.js **LTS** | https://nodejs.org/ | `node -v` |
| pnpm (via Corepack, fourni avec Node) | https://pnpm.io/installation | `corepack enable` puis `pnpm -v` |
| Docker Desktop (gratuit en usage personnel) | https://www.docker.com/products/docker-desktop/ | `docker version` |
| Git | https://git-scm.com/downloads | `git --version` |
| GitHub CLI | https://cli.github.com/ | `gh --version`, puis `gh auth login` |
| Claude Code | https://docs.claude.com/en/docs/claude-code/overview | `claude --version` (connecte-toi avec ton abonnement) |

Sur ton **iPhone** : installe **Expo Go** depuis l'App Store (https://expo.dev/go).

> Docker Desktop doit être **lancé** avant toute commande `docker compose`.

---

## Étape 2 — Créer les comptes et les clés gratuites (≈ 20 min)

Garde les clés dans un gestionnaire de mots de passe ; ne les colle jamais dans un chat ni
dans le code.

**Indispensables**
1. **Mistral** — https://console.mistral.ai/ : crée un compte (formule « Gratuit », pas de
   carte), puis **API Keys → Create new key**. Elle sert aux embeddings et au repli des agents.
   **N'active jamais le pay-as-you-go** (Abonnement) : sans lui, rien n'est facturé. Tes
   limites réelles sont visibles sur https://admin.mistral.ai/plateforme/limits.
2. **Groq** — https://console.groq.com/keys : crée un compte (Google ou e-mail), puis
   **Create API Key**. Limites : https://console.groq.com/docs/rate-limits.
3. **Google AI Studio (Gemini)** — https://aistudio.google.com/apikey : **Create API key**.
4. **Langfuse Cloud** (observabilité, offre Hobby gratuite) — https://cloud.langfuse.com :
   crée une organisation, un projet « hotelia », puis **Settings → API Keys** : note la
   *public key* et la *secret key*. Choisis la région **EU**.
5. **Expo** — https://expo.dev/signup : compte gratuit (partage de l'app, APK Android).

**Optionnels**
- OpenRouter (secours) — https://openrouter.ai/keys
- Ollama (travailler hors ligne) — https://ollama.com/download, puis
  `ollama pull qwen3` et `ollama pull nomic-embed-text`
- Clé Context7 (limites plus hautes pour la doc des librairies) — https://context7.com/dashboard
- AWS Free Tier (variante Claude sur Bedrock, phase 4) — https://aws.amazon.com/free/ : crée un
  **budget avec alerte** le jour même.

---

## Étape 3 — Préparer le dossier et le repo privé (≈ 5 min)

1. Décompresse `hotelia-kit.zip`. Vérifie que les **fichiers cachés** sont là :
   `.claude/`, `.mcp.json`, `.env.example`, `.gitignore`
   (Mac : `Cmd + Maj + .` dans le Finder ; Windows : Affichage → Éléments masqués).
2. Ouvre un terminal dans le dossier et lance :
   ```bash
   git init
   git add -A
   git commit -m "chore: project kit"
   gh repo create hotelia --private --source=. --push
   ```
   Le repo reste **privé** jusqu'à la phase 15.

---

## Étape 4 — Remplir le fichier `.env` (≈ 5 min)

```bash
cp .env.example .env
```
Ouvre `.env` et remplis au minimum :

| Variable | Valeur |
|---|---|
| `MISTRAL_API_KEY`, `GROQ_API_KEY`, `GOOGLE_API_KEY` | tes 3 clés de l'étape 2 |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | clés Langfuse (laisse `LANGFUSE_HOST=https://cloud.langfuse.com`) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | deux valeurs différentes générées avec `openssl rand -base64 48` (Mac/Linux, ou Git Bash sous Windows) |
| `EXPO_PUBLIC_API_URL` | **laisse vide** : l'app mobile trouve seule l'adresse de ton PC, quel que soit le réseau (voir étape 7) |

Le reste (Web Push, déploiement, AWS) se remplit plus tard, quand la phase concernée le demande.
`.env` n'est jamais commité (`.gitignore`) et Claude Code n'a pas le droit de le lire
(`.claude/settings.json`).

---

## Étape 5 — Lancer Claude Code et démarrer la phase 0

1. Dans le dossier : `claude`
2. Il te propose d'activer les serveurs MCP du projet **Playwright** et **Context7** : accepte.
3. Vérifie :
   - `/mcp` → `playwright` et `context7` sont connectés ;
   - tape `/` : les commandes du kit `/preflight`, `/phase`, `/review` et `/eval` apparaissent
     (la commande `/agents` n'existe plus : demande plutôt « Liste les sous-agents disponibles
     dans ce projet » pour voir les 8 sous-agents).
   Si Playwright demande un navigateur : `npx playwright install chromium`.
4. Tape `/preflight 0` et attends la liste « prêt / à corriger ».
5. Si tout est prêt, colle ce message (remplace le SDK par celui affiché dans Expo Go) :

   > Lance /phase 0. La couche packages/llm est la fondation de tout le reste : confie-la au
   > sous-agent llm-platform-engineer, vérifie avec Context7 les identifiants de modèles gratuits
   > actuels, et teste la bascule entre fournisseurs. Les fournisseurs sans clé doivent être
   > ignorés dans les chaînes de bascule, avec un avertissement dans llm:check. Pour le traçage,
   > suis la documentation officielle de Langfuse pour LangChain.js et LangGraph.js, consultée via
   > Context7, et branche-le uniquement dans packages/llm/src/tracing.ts. Mes clés configurées :
   > Mistral, Groq, Google, OpenRouter, Langfuse Cloud (région EU). Expo Go sur mon iPhone : SDK XX.

6. Relis le plan qu'il propose, crée toi-même la branche qu'il suggère
   (`git switch -c phase/00-foundations`), puis réponds « Plan validé, branche créée, vas-y ».

---

## Étape 6 — Avancer phase par phase

- **C'est toi qui commites.** Claude Code n'a pas le droit de lancer `git add`, `commit`, `push`
  ni d'ouvrir de PR (bloqué dans `.claude/settings.json`). Au début de la phase, crée la branche
  qu'il propose : `git switch -c phase/NN-nom-court`. À chaque incrément, il s'arrête avec la liste
  des fichiers et un message de commit : relis avec `git diff`, puis
  `git add -A && git commit -m "<message proposé>"`. En fin de phase : `git push -u origin HEAD`,
  puis `gh pr create` avec le titre et la description qu'il propose.
- Une phase = une session : à la fin, `acceptance-verifier` doit annoncer « Phase N: ready ».
- Fais les vérifications manuelles qu'il liste (notamment sur l'iPhone), puis merge la PR de la
  phase sur GitHub.
- `/clear`, puis `/preflight N+1` et, si tout est « prêt », `/phase N+1`.
- Ordre conseillé : **0 → 1 → 2 → 3 → 4 → 15** (démo en ligne), puis les ➕ (5, 6, 7, 11, 13 et
  le rapport vocal de la phase 9), puis les 🎁.

| Commande | Ce qu'elle fait |
|---|---|
| `/preflight N` | contrôle préalable sans rien modifier : outils, Docker, GitHub, quotas LLM, cohérence du kit pour la phase N — à lancer avant chaque phase, après un changement de machine ou de réseau, et avant une démo |
| `/phase N` | plan → implémentation avec les sous-agents → relecture → vérification → README |
| `/review` | relecture du code, de la sécurité et des écrans avant un commit important |
| `/eval <fonctionnalité>` | évals d'un agent (ex. `/eval 2.3 surbooking`) |

Sous-agents : `llm-platform-engineer` · `mobile-expo-specialist` · `eval-designer` ·
`code-reviewer` · `security-tester` · `ui-checker` · `acceptance-verifier` · `docs-writer`
(rôles dans `CLAUDE.md`, section « Sous-agents »).

---

## Étape 7 — Tester sur l'iPhone (à partir de la phase 5)

1. PC et iPhone sur le **même Wi-Fi** ; `pnpm dev` puis `pnpm mobile`.
2. Scanne le QR code affiché avec l'**appareil photo** de l'iPhone → l'app s'ouvre dans Expo Go.
3. **Où que tu sois** (domicile, bureau de l'ESN, chez un client) :

   | Situation | Que faire |
   |---|---|
   | Wi-Fi perso (domicile) | rien : l'app déduit seule l'adresse de ton PC |
   | Wi-Fi d'entreprise qui isole les appareils (l'app ne trouve pas l'API) | `pnpm mobile:tunnel` (Expo en tunnel + tunnel Cloudflare gratuit vers l'API) |
   | Réseau bloqué ou instable | active le **partage de connexion de l'iPhone** et connecte le PC dessus : même réseau garanti |
   | **Démo chez le client** | ne dépends pas du réseau local : utilise la **version en ligne** (phase 15), active le mode `replay` depuis l'écran admin, garde le partage de connexion en secours et la vidéo en dernier recours |

   L'écran « Diagnostic » de l'app affiche l'adresse de l'API utilisée et teste la connexion.
   Autorise aussi Node dans le pare-feu du PC si macOS le demande.
4. **Notifications** : Expo Go ne reçoit pas de notifications push distantes (depuis le SDK 53) ;
   l'app affiche des notifications locales. Pour le vrai push sur iPhone, utilise la **PWA** :
   ouvre l'app web dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil**, ouvre-la
   depuis l'écran d'accueil et autorise les notifications (iOS 16.4 ou plus).

---

## Étape 8 — Mettre la démo en ligne gratuitement (phase 15)

1. **Oracle Cloud Always Free** — https://www.oracle.com/cloud/free/ : la carte bancaire sert
   uniquement à vérifier ton identité (pas de débit tant que tu ne passes pas en compte payant).
   Crée une instance **VM.Standard.A1.Flex** (ARM), 4 OCPU / 24 Go, image Ubuntu. Si la région
   affiche « out of capacity », réessaie plus tard ou à un autre moment de la journée.
2. **DuckDNS** — https://www.duckdns.org/ : crée un sous-domaine pointant vers l'IP de la VM.
   Caddy obtiendra le certificat HTTPS automatiquement.
3. Claude Code prépare `deploy/` (Docker Compose de prod, Caddyfile, images **ARM64**) et le
   déploiement par GitHub Actions.
4. **Vercel** — https://vercel.com/signup (offre Hobby) : importe le repo, dossier `apps/web`,
   variable `NEXT_PUBLIC_API_URL=https://<ton-sous-domaine>.duckdns.org`.
5. **Mobile** : `eas update` pour publier une version à ouvrir dans Expo Go, `eas build -p android
   --profile preview` pour un APK Android (offre gratuite : 30 builds/mois).
6. **Claude Desktop** — https://claude.ai/download : suis `docs/guides/claude-desktop.md` (écrit
   en phase 11). L'offre gratuite accepte les serveurs MCP locaux ; le pont `mcp-remote`
   relie Claude Desktop à ton serveur MCP avec ton jeton d'accès.
7. Rends le repo public (`gh repo edit --visibility public`) **toi-même**, une fois le README
   et l'historique propres.

---

## Changer de fournisseur et gérer les quotas

- Tout le profil : `LLM_PROFILE=free` (défaut) `| local | mixed | bedrock`
- Un seul rôle : `LLM_AGENT=groq:openai/gpt-oss-120b`
- Vérifier : `pnpm llm:check` (clé, quota restant, capacités) — Comparer : `pnpm evals:bench`
- Quota épuisé : la bascule vers le fournisseur suivant est automatique.
- Démo sans risque : `LLM_RECORD_MODE=replay` rejoue des réponses enregistrées.
- Langfuse proche des 50 000 unités/mois : baisse `LANGFUSE_SAMPLE_RATE`.

## Dépannage rapide

| Symptôme | Cause probable | Solution |
|---|---|---|
| `429 Too Many Requests` | quota gratuit atteint | attendre ; la bascule doit prendre le relais ; vérifier `pnpm llm:check` |
| L'app Expo refuse de s'ouvrir sur l'iPhone | SDK du projet ≠ version d'Expo Go | demander à `mobile-expo-specialist` d'aligner la version de SDK |
| `/mcp` : serveur déconnecté | `npx` lent au premier lancement, ou Node absent du PATH | relancer `claude` ; vérifier `node -v` |
| `docker compose` échoue | Docker Desktop pas lancé | lancer Docker Desktop |
| Aucune trace dans Langfuse | mauvaise région ou mauvaises clés | vérifier `LANGFUSE_HOST` et les clés du projet |
| Instance Oracle impossible à créer | capacité ARM épuisée dans la région | réessayer plus tard |
