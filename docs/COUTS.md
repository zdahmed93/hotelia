# Coûts du projet

Remplace `docs/GRATUITE.md` depuis le 17 décembre 2026 : le projet est passé au 100 % AWS
(constitution, principes IV et X). Les prix et les offres changent souvent : revérifie chaque
ligne dans la console AWS ou le calculateur de prix au moment de t'en servir. Les montants
ci-dessous sont des **ordres de grandeur**, à remplacer par les coûts mesurés (spec 004).

## Le compte AWS
- Un compte créé depuis le 15 juillet 2025 a droit à l'offre gratuite actuelle : **jusqu'à 200 $
  de crédits** (100 $ à l'inscription, jusqu'à 100 $ de plus en essayant certains services),
  sur une offre « Free » qui dure **6 mois au plus**. Ensuite, passer à l'offre payante ou le
  compte est fermé (90 jours pour récupérer les ressources). Quelqu'un qui a déjà eu un compte
  AWS n'a pas droit aux crédits.
- Source : [AWS Free Tier](https://aws.amazon.com/free/),
  [FAQ](https://aws.amazon.com/free/faqs/).
- À vérifier à la création : l'accès aux modèles d'Anthropic sur Bedrock passe par AWS
  Marketplace et des critères propres à chaque modèle ; des comptes neufs ont été bloqués. Si
  c'est le cas, utiliser les modèles Amazon (Nova, Titan) ou passer à l'offre payante (les
  crédits restants continuent de s'appliquer).
- **Plafond** : tant que le compte reste sur le free plan, AWS ne débite jamais la carte
  bancaire (elle ne sert qu'au passage au payant) ; la dépense s'arrête aux crédits. C'est le
  meilleur plafond possible : ne pas le perdre par accident.
- **Passage automatique et définitif au payant** : rejoindre ou créer une organisation (AWS
  Organizations, donc aussi activer IAM Identity Center pour accéder au compte), monter une
  landing zone Control Tower, rejoindre l'AWS Partner Network, etc. **Ne jamais le faire** tant
  que le free plan suffit.
- Dès la création : **alertes de budget** (AWS Budgets, par exemple 5 $, 20 $ et 50 $, par
  e-mail) ; MFA sur le compte root, puis un utilisateur IAM avec MFA pour le quotidien ; accès
  en ligne de commande par `aws login --profile hotelia` (identifiants temporaires), jamais de
  clé longue durée.
- **Si un jour le compte passe au payant** (par exemple pour un service absent du free plan) :
  fixer tout de suite une **limite de dépense mensuelle** (à partir de 20 $) ; une fois atteinte,
  AWS met le projet en pause et arrête ses ressources jusqu'au mois suivant.
- Sources : [plans de l'offre gratuite](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html),
  [instances d'IAM Identity Center](https://docs.aws.amazon.com/singlesignon/latest/userguide/account-instances-identity-center.html),
  [`aws login`](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html).

## Ce qui consomme des crédits

| Poste | Quand | Ordre de grandeur | Comment le limiter |
|---|---|---|---|
| Bedrock (modèles, embeddings, rerank) | développement des fonctionnalités d'IA, évals, démo | selon les tokens ; modèles légers pour le routage | rejeu des réponses enregistrées, cache sémantique, routage vers le modèle léger, évals complètes à la demande seulement |
| Amazon Transcribe (`stt`) | rapport vocal, formation orale, interprète | à la minute d'audio | audios d'exemple courts, rejeu en test |
| ECS Fargate ARM, 10 services | démo déployée | ~70 à 90 $ / mois si allumée en continu | allumer pour une démo puis `cdk destroy` |
| Amazon MSK (Kafka), 2 petits brokers | démo déployée | ~60 à 80 $ / mois | idem ; MSK Serverless est bien plus cher |
| RDS for PostgreSQL, petite instance | démo déployée | ~15 à 25 $ / mois | idem ; données recréées par le seed |
| ALB | démo déployée | ~20 $ / mois | idem |
| AgentCore (Runtime, Gateway, Memory) | démo déployée | à l'usage (Identity sans surcoût avec Runtime ou Gateway) | idem |
| CloudWatch (traces, journaux) | démo déployée | ingestion et stockage | rétention courte, échantillonnage |
| Amplify Hosting, Route 53, SES | démo déployée | quelques dollars par mois | — |

Ordre de grandeur d'une démo allumée en continu : **~170 à 220 $ par mois**, soit environ un
mois de crédits. Facturée à l'heure, une démo allumée quelques jours coûte peu. Pas de
passerelle NAT (~35 $ / mois) : tâches en sous-réseaux publics protégées par des groupes de
sécurité.

## Ce qui reste gratuit

| Brique | Service | Limite qui compte |
|---|---|---|
| Tests unitaires, e2e et CI | faux modèle Bedrock + réponses enregistrées (`LLM_RECORD_MODE=replay`) | aucun identifiant AWS, aucun crédit |
| Développement local | Docker Compose : Postgres, Kafka (KRaft), Qdrant, Mailpit | RAM du Mac |
| Repo et CI | GitHub (repo privé) + GitHub Actions | quota mensuel de minutes pour un repo privé |
| Mobile : développement | [Expo Go](https://expo.dev/go) sur iPhone | SDK imposé par l'Expo Go de l'App Store ; pas de push distant |
| Mobile : partage et APK | [EAS](https://expo.dev/signup) — Free | 30 builds / mois (dont 15 iOS), mises à jour pour 1 000 utilisateurs actifs / mois |
| Push sur iPhone | Web Push de la PWA (clés VAPID) | iOS 16.4+, PWA ajoutée à l'écran d'accueil |
| Push Android (optionnel) | development build EAS + Firebase Cloud Messaging | — |
| Copilote dans un assistant IA (5.3) | [Claude Desktop](https://claude.ai/download), offre gratuite comprise | serveurs MCP locaux seulement → pont `mcp-remote` |
| Outils de développement | Playwright MCP, Context7, Graphify | Context7 : limites plus basses sans clé |
| Agents de code | Claude Code (abonnement), Mistral Vibe | limites de chaque abonnement |

## Ce qui est volontairement hors périmètre
- **Compte Apple Developer** : seulement pour une app iOS autonome (TestFlight) et le push natif
  iOS. Expo Go + PWA suffisent.

## Données
Toutes les données du projet sont fictives (constitution, principe I) : rien de réel ne part
vers Bedrock ni vers un autre service.
