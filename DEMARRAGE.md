# Démarrer le projet avec Claude Code — guide pas à pas

Le projet suit **Spec Kit** et une architecture **100 % AWS** depuis le 17 décembre 2026
(constitution : `.specify/memory/constitution.md`). Coûts et crédits AWS :
[`docs/COUTS.md`](docs/COUTS.md). Ce guide sert aussi à réinstaller le projet sur une autre
machine.

> **Transition en cours** : jusqu'à la fin de la spec 001, le code utilise encore l'ancienne
> couche multi-fournisseur (clés Mistral, Groq, Google dans `.env`) et l'API unique
> `apps/api`. La spec 001 passe à Bedrock et aux microservices ; `.env.example` sera mis à jour
> avec elle.

---

## Étape 1 — Installer les outils sur ton Mac (≈ 30 min)

| Outil | Lien | Vérifier dans un terminal |
|---|---|---|
| Node.js **24** | https://nodejs.org/ | `node -v` |
| pnpm (via Corepack, fourni avec Node) | https://pnpm.io/installation | `corepack enable` puis `pnpm -v` |
| Docker Desktop (gratuit en usage personnel) | https://www.docker.com/products/docker-desktop/ | `docker version` |
| Git | https://git-scm.com/downloads | `git --version` |
| GitHub CLI | https://cli.github.com/ | `gh --version`, puis `gh auth login` |
| uv (pour Spec Kit et Graphify) | https://docs.astral.sh/uv/ | `uv --version` |
| Spec Kit | `uv tool install specify-cli --from git+https://github.com/github/spec-kit.git@vX.Y.Z` | `specify --version` |
| AWS CLI v2 | https://aws.amazon.com/cli/ | `aws --version` |
| Claude Code | https://docs.claude.com/en/docs/claude-code/overview | `claude --version` (connecte-toi avec ton abonnement) |

Optionnels : Graphify (`uv tool install graphifyy`), Mistral Vibe (`docs/agents-ia.md`).
Sur ton **iPhone** : installe **Expo Go** depuis l'App Store (https://expo.dev/go).

> Docker Desktop doit être **lancé** avant toute commande `docker compose`.

---

## Étape 2 — Créer les comptes (≈ 30 min)

1. **AWS** — https://aws.amazon.com/free/ : à créer **au moment de développer la première
   fonctionnalité qui appelle Bedrock** (la spec 001), pour ne pas faire courir trop tôt les
   6 mois de crédits. Le jour même :
   - choisis l'offre **Free** et la région **Europe (Francfort) `eu-central-1`** ;
   - crée des **alertes de budget** (AWS Budgets, par exemple 5 $, 20 $ et 50 $, par e-mail) ;
   - active la **MFA du compte root**, puis ne t'en sers plus au quotidien ;
   - crée **ton utilisateur IAM** (IAM → Users) avec MFA et accès console ; politiques
     `AdministratorAccess` (à restreindre plus tard) et `SignInLocalDevelopmentAccess` ;
   - sur le Mac (AWS CLI 2.32 ou plus) : `aws login --profile hotelia`, qui ouvre ta session
     console et donne à la CLI des identifiants temporaires renouvelés automatiquement ; garde ce
     profil à part de tes autres profils AWS ;
   - **n'active jamais AWS Organizations ni IAM Identity Center** tant que le compte est sur le
     free plan : leur activation le fait passer au payant, sans retour possible ;
   - dans la console Bedrock, ouvre le catalogue de modèles et remplis le **formulaire de cas
     d'usage Anthropic** ; vérifie que Claude, les embeddings et Rerank répondent (sinon : modèles
     Amazon Nova / Titan, voir `docs/COUTS.md`).
2. **Expo** — https://expo.dev/signup : compte gratuit (partage de l'app, APK Android).
3. Optionnel : **clé Context7** (limites plus hautes pour la doc des librairies) —
   https://context7.com/dashboard.

Garde les identifiants dans un gestionnaire de mots de passe ; ne les colle jamais dans un chat
ni dans le code. Aucune clé AWS longue durée : la session SSO donne des identifiants temporaires.

---

## Étape 3 — Récupérer le dépôt (≈ 5 min)

```bash
gh repo clone <ton-compte>/hotelia && cd hotelia
pnpm i
GRAPHIFY_BACKEND=none graphify update .   # optionnel : graphe du code
```
Le repo reste **privé** jusqu'à la spec « Vitrine ».

---

## Étape 4 — Remplir le fichier `.env` (≈ 5 min)

```bash
cp .env.example .env
```
Remplis ce que `.env.example` demande, au minimum :

| Variable | Valeur |
|---|---|
| `AWS_PROFILE`, `AWS_REGION` | `hotelia` et `eu-central-1` (dès que la spec 001 les introduit) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | deux valeurs différentes générées avec `openssl rand -base64 48` |
| `EXPO_PUBLIC_API_URL` | **laisse vide** : l'app mobile trouve seule l'adresse de ton Mac (étape 7) |

`.env` n'est jamais commité (`.gitignore`) et Claude Code n'a pas le droit de le lire
(`.claude/settings.json`).

---

## Étape 5 — Lancer Claude Code

1. Dans le dossier : `claude`
2. Il te propose d'activer les serveurs MCP du projet **Playwright** et **Context7** : accepte.
3. Vérifie :
   - `/mcp` → `playwright` et `context7` sont connectés ;
   - tape `/` : les skills `speckit-*` et `/preflight`, `/relecture`, `/eval` apparaissent.
   Si Playwright demande un navigateur : `npx playwright install chromium`.
4. `docker compose up -d`, puis `/preflight` et attends la liste « prêt / à corriger ».

---

## Étape 6 — Avancer spec par spec, sur `main`

L'ordre des specs est dans `docs/ROADMAP.md`. Pour chacune :

1. `/preflight NNN` (environnement, session AWS si la spec appelle Bedrock).
2. `/speckit-specify <la fonctionnalité, d'après la ROADMAP>` → relis et valide `spec.md`.
3. `/speckit-clarify` si des points restent flous.
4. `/speckit-plan` → relis `plan.md` et `research.md` (décisions, alternatives) et valide.
5. `/speckit-tasks`, puis `/speckit-analyze` (cohérence spec, plan et tâches).
6. `/speckit-implement`.

- **C'est toi qui commites, sur `main`.** Claude Code n'a pas le droit de lancer de commande git
  d'écriture (bloqué dans `.claude/settings.json` et par un hook). Après chaque tâche ou groupe
  de tâches, il s'arrête avec la liste des fichiers et un message de commit : relis avec
  `git diff`, puis `git add -A && git commit -m "<message proposé>" && git push`. Dis-lui
  « c'est commité » : il coche les tâches dans `tasks.md`. Puis `/clear` : le hook SessionStart
  lui redonne la spec active et ses prochaines tâches.
- La spec se termine par ses tâches de clôture : `/relecture`, `ui-checker` si des écrans web ont
  changé, `acceptance-verifier NNN` jusqu'à « Spec NNN: ready », puis la documentation.
- Fais les vérifications manuelles qu'il liste (notamment sur l'iPhone).

| Commande | Ce qu'elle fait |
|---|---|
| `/preflight [NNN]` | contrôle préalable sans rien modifier : outils, Docker, GitHub, session AWS, cohérence du kit — avant chaque spec, après un changement de machine ou de réseau, et avant une démo |
| `/speckit-*` | le cycle Spec Kit (specify, clarify, plan, tasks, analyze, implement, converge, checklist, constitution) |
| `/relecture` | relecture du code, de la sécurité et des écrans avant un commit important |
| `/eval <fonctionnalité>` | évals d'un agent (ex. `/eval 2.3 surbooking`) |

Sous-agents : `llm-platform-engineer` · `mobile-expo-specialist` · `eval-designer` ·
`code-reviewer` · `security-tester` · `ui-checker` · `acceptance-verifier` · `docs-writer`
(rôles dans `CLAUDE.md`).

---

## Étape 7 — Tester sur l'iPhone (à partir de la spec mobile)

1. Mac et iPhone sur le **même Wi-Fi** ; `pnpm dev` puis `pnpm mobile`.
2. Scanne le QR code affiché avec l'**appareil photo** de l'iPhone → l'app s'ouvre dans Expo Go.
3. **Où que tu sois** (domicile, bureau de l'ESN, chez un client) :

   | Situation | Que faire |
   |---|---|
   | Wi-Fi perso (domicile) | rien : l'app déduit seule l'adresse de ton Mac |
   | Wi-Fi d'entreprise qui isole les appareils (l'app ne trouve pas l'API) | `pnpm mobile:tunnel` (Expo en tunnel + tunnel Cloudflare gratuit vers la `gateway`) |
   | Réseau bloqué ou instable | active le **partage de connexion de l'iPhone** et connecte le Mac dessus |
   | **Démo chez le client** | utilise la **version déployée sur AWS** (allumée pour l'occasion), active le mode `replay` depuis l'écran admin, garde le partage de connexion en secours et la vidéo en dernier recours |

   L'écran « Diagnostic » de l'app affiche l'adresse de l'API utilisée et teste la connexion.
   Autorise aussi Node dans le pare-feu du Mac si macOS le demande.
4. **Notifications** : Expo Go ne reçoit pas de notifications push distantes (depuis le SDK 53) ;
   l'app affiche des notifications locales. Pour le vrai push sur iPhone, utilise la **PWA** :
   ouvre l'app web dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil**, ouvre-la
   depuis l'écran d'accueil et autorise les notifications (iOS 16.4 ou plus).

---

## Étape 8 — Mettre la démo en ligne sur AWS (spec « Déploiement AWS »)

1. Claude Code prépare `infra/` (CDK : ECS Fargate ARM, ECR, MSK, RDS, ALB, AgentCore, Amplify
   Hosting, Route 53, SES, CloudWatch) ; **toi seul** lances `cdk deploy` (refusé à Claude Code).
2. Après la démo : `cdk destroy`. Une démo allumée en continu coûte environ un mois de crédits
   par mois (`docs/COUTS.md`) ; facturée à l'heure, une démo de quelques jours coûte peu.
3. **Mobile** : `eas update` pour publier une version à ouvrir dans Expo Go, `eas build -p android
   --profile preview` pour un APK Android (offre gratuite : 30 builds/mois).
4. **Claude Desktop** — https://claude.ai/download : suis `docs/guides/claude-desktop.md` (écrit
   avec la spec 5.3). L'offre gratuite accepte les serveurs MCP locaux ; le pont `mcp-remote`
   relie Claude Desktop aux outils MCP avec ton jeton d'accès.
5. Rends le repo public (`gh repo edit --visibility public`) **toi-même**, une fois le README
   et l'historique propres.

---

## Modèles et crédits

- Un modèle par rôle, dans `.env` : `LLM_AGENT=<id de modèle Bedrock>` (et `LLM_ROUTER`,
  `LLM_VISION`, `LLM_JUDGE`, `LLM_EMBEDDING`, `LLM_RERANK`…, selon `.env.example`).
- Vérifier : `pnpm llm:check` (session AWS, modèle, capacités) — Comparer : `pnpm evals:bench`.
- Modèle limité ou en erreur : la bascule vers un autre modèle Bedrock du même rôle est
  automatique.
- Démo et tests sans crédits : `LLM_RECORD_MODE=replay` rejoue des réponses enregistrées.

## Dépannage rapide

| Symptôme | Cause probable | Solution |
|---|---|---|
| `ExpiredToken` / `UnrecognizedClientException` | session AWS expirée ou absente | `aws login --profile hotelia` |
| `AccessDeniedException` sur un modèle | modèle non activé ou indisponible sur le compte | console Bedrock → catalogue de modèles ; sinon autre modèle (`docs/COUTS.md`) |
| `ThrottlingException` | limite de débit Bedrock | attendre ; la bascule doit prendre le relais ; vérifier `pnpm llm:check` |
| L'app Expo refuse de s'ouvrir sur l'iPhone | SDK du projet ≠ version d'Expo Go | demander à `mobile-expo-specialist` d'aligner la version de SDK |
| `/mcp` : serveur déconnecté | `npx` lent au premier lancement, ou Node absent du PATH | relancer `claude` ; vérifier `node -v` |
| `docker compose` échoue | Docker Desktop pas lancé | lancer Docker Desktop |
| Alerte de budget AWS | démo restée allumée | `cdk destroy` |
