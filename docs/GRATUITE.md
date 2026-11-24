# Faisabilité 100 % gratuite

Vérifié en novembre 2026. Les offres gratuites changent souvent : revérifie chaque ligne dans la
console du service au moment de t'en servir. Coût total du projet avec ce plan : **0 €**
(seul Oracle Cloud demande une carte bancaire, pour vérification uniquement).

## Briques et offres gratuites

| Brique | Service | Offre gratuite | Carte bancaire | Limite qui compte | Si on la dépasse |
|---|---|---|---|---|---|
| Embeddings, repli des agents | [Mistral](https://console.mistral.ai/) — formule « Gratuit » | ~10 $ d'usage API par mois ; pas d'accès à `mistral-large` | non ; **ne jamais activer le pay-as-you-go** | `ministral-8b` : 2 req/min ; `mistral-embed` : 60 req/min (mesuré) | au-delà des 10 $ : appels refusés, jamais facturés |
| Routage, classification, transcription | [Groq](https://console.groq.com/keys) — Free plan | gpt-oss-120b, Whisper, Prompt Guard | non | gpt-oss-120b : 8 000 tokens/min, 1 000 req/jour ; Whisper : 2 000 req/jour | prompts courts seulement (routage, juge, classification) ; bascule vers Gemini / Mistral |
| LLM agents (RAG, avis, surbooking…), reranking, vision | [Google AI Studio](https://aistudio.google.com/apikey) | modèles Flash et Flash-Lite, Gemini Embedding 2 | non | quotas **comptés par modèle** : `gemini-3.8-flash` 5 req/min et **20 req/jour** (mesuré, réservé à la vision) ; Flash-Lite ~10 req/min, ~1 500 req/jour annoncés (agent + reranking) | limiteur ; agent : bascule vers Flash, Mistral `ministral-8b`, Groq (si le prompt tient), OpenRouter |
| Secours | [OpenRouter](https://openrouter.ai/keys) | modèles `:free` | non | 50 req/jour | dernier recours |
| Hors ligne (optionnel) | [Ollama](https://ollama.com/download), installé nativement sur le Mac (pas dans Docker : pas de GPU Metal) | illimité, sur ton PC | non | puissance de ton PC | — |
| Embeddings | Mistral (`mistral-embed`) | inclus dans le Free mode | non | idem Mistral | Gemini Embedding 2 ou Ollama (réindexation) |
| Reranking | rôle `rerank` dédié : Gemini Flash-Lite (`google:gemini-3.5-flash-lite`) ; cross-encoder local (transformers.js) prévu, pas encore implémenté | gratuit | non | quota Google de Flash-Lite | `LLM_RERANK=none` |
| Observabilité | [Langfuse Cloud](https://cloud.langfuse.com) — Hobby | 50 000 unités/mois, 30 jours d'historique, 2 utilisateurs | non | ~7 unités par trace d'agent → ~7 000 traces/mois | `LANGFUSE_SAMPLE_RATE` ; auto-hébergement en option |
| Base de données, vecteurs, files | PostgreSQL, Qdrant, Redis, Mailpit sous Docker | open source | non | RAM de ton PC / de la VM | — |
| Démo en ligne : backend | [Oracle Cloud Always Free](https://www.oracle.com/cloud/free/) | VM ARM Ampere A1 : 4 cœurs, 24 Go de RAM, 200 Go de disque | **oui, vérification seulement** (pas de débit sans passage en payant) | ARM64 : images multi-architecture ; capacité parfois indisponible selon la région | réessayer plus tard ou dans une autre région |
| Démo en ligne : web | [Vercel](https://vercel.com/signup) — Hobby | hébergement Next.js | non | usage personnel non commercial | — |
| Nom de domaine + HTTPS | [DuckDNS](https://www.duckdns.org/) + Caddy | sous-domaine gratuit, certificat automatique | non | — | — |
| Mobile : développement | [Expo Go](https://expo.dev/go) sur iPhone | gratuit | non | version de SDK imposée par l'Expo Go de l'App Store ; **pas de push distant** | notifications locales + Web Push via la PWA |
| Mobile : partage et APK | [EAS](https://expo.dev/signup) — Free | 30 builds/mois (dont 15 iOS), mises à jour pour 1 000 utilisateurs actifs/mois | non | builds en file basse priorité | attendre le mois suivant |
| Push sur iPhone | Web Push de la PWA (clés VAPID) | gratuit | non | iOS 16.4+, PWA ajoutée à l'écran d'accueil | — |
| Push Android (optionnel) | development build EAS + [Firebase Cloud Messaging](https://console.firebase.google.com/) | gratuit | non | — | — |
| E-mails | Mailpit (local) ; en ligne : service SMTP gratuit (ex. Oracle Email Delivery) | gratuit | non | quelques dizaines à centaines d'e-mails/jour | rapport consultable dans l'app |
| Copilote dans un assistant IA (5.3) | [Claude Desktop](https://claude.ai/download), offre gratuite comprise | serveurs MCP locaux | non | offre gratuite : serveurs locaux seulement → pont `mcp-remote` | — |
| Repo et CI | GitHub (repo privé) + GitHub Actions | gratuit | non | quota mensuel de minutes Actions pour les repos privés | CI légère : pas d'évals complètes |
| Outils de dev de Claude Code | [Playwright MCP](https://playwright.dev/mcp/clients/claude-code), [Context7](https://context7.com) | gratuits | non | Context7 : limites plus basses sans clé | clé gratuite Context7 |
| Développement | Claude Code | ton abonnement Claude | — | limites d'usage de l'abonnement | une phase par session, `/clear` entre deux |

## Ce qui est volontairement payant et optionnel
- **AWS** (Bedrock avec Claude, AgentCore, EventBridge) : seulement si tu as des crédits AWS Free
  Tier, pour la variante « production » de la démo (phase 4, option).
- **Compte Apple Developer** : seulement pour une vraie app iOS autonome (TestFlight) et le push
  natif iOS. Non nécessaire : Expo Go + PWA suffisent.

## Les 4 contraintes qui ont façonné l'architecture
1. **Débits gratuits faibles** → limiteur de débit par fournisseur, bascule automatique, cache
   sémantique, mode enregistrement / rejeu, évals complètes en local seulement.
2. **Groq limité à 8 000 tokens/min sur gpt-oss-120b** → les prompts longs (RAG, surbooking)
   vont sur Gemini Flash-Lite ; Groq sert au routage, au juge, à la classification et à la
   transcription.
3. **Pas de push distant dans Expo Go, push iOS natif payant** → notifications locales dans
   l'app, vrai push par la PWA.
4. **Langfuse auto-hébergé trop lourd pour un portable et une petite VM** → Langfuse Cloud
   (Hobby) par défaut, avec échantillonnage.

## Données
Les offres gratuites de Mistral et de Google peuvent utiliser tes requêtes pour entraîner
leurs modèles. C'est acceptable ici **uniquement** parce que toutes les données du projet sont
fictives. Ne mets jamais de vraies données de client dans ce projet.
