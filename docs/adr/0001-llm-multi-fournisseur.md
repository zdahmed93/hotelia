# ADR 0001 — Couche LLM multi-fournisseur, gratuite d'abord

Statut : accepté. Révisé le 24 novembre 2026 (phase 0) : rôle `rerank` dédié sur Gemini
Flash-Lite, fournisseurs sans clé ignorés, Groq seulement si le prompt tient dans son budget,
emplacements `local` prévus pour `stt` et `rerank`, Ollama natif, sources du quota restant,
traçage Langfuse via OpenTelemetry. Puis, après mesure des limites réelles des comptes
gratuits (`pnpm llm:check`, point 15) : l'offre gratuite de Mistral ne donne pas accès à
`mistral-large` ; le rôle `agent` passe sur Gemini Flash-Lite et le juge sur Groq.

## Contexte
- Le développement doit être gratuit : on utilise les offres gratuites de Google Gemini, Groq,
  Mistral, OpenRouter et des modèles locaux (Ollama). Chacune a des quotas limités
  (requêtes par minute, tokens par minute, requêtes par jour) qui évoluent : vérifier dans
  chaque console.
- Une démo sur Claude via Amazon Bedrock est possible en option (crédits AWS Free Tier), sans
  que le projet en dépende.
- En entreprise, pouvoir changer de fournisseur (coût, souveraineté, disponibilité) sans
  réécrire l'application est un vrai besoin.

## Décision
1. **Une seule porte d'entrée** : `packages/llm` expose `getChatModel(role)`,
   `getEmbeddings()`, `getReranker()` et `getTranscriber()`. Le reste du code ne connaît que des
   rôles.
2. **Intégrations LangChain.js** pour chaque fournisseur (compatibles LangGraph.js, appel
   d'outils et sorties structurées unifiés) : `@langchain/mistralai`, `@langchain/groq`,
   `@langchain/google-genai`, `@langchain/openai` (pour OpenRouter via `baseURL`),
   `@langchain/ollama`, `@langchain/aws` (`ChatBedrockConverse`). Transcription : API
   compatible OpenAI (Groq) ou whisper.cpp en local, derrière `getTranscriber()`.
3. **Rôles** et capacités requises :

   | Rôle | Usage | Capacités requises |
   |---|---|---|
   | `router` | superviseur, classification, routage, interprète (vitesse) | toolCalling, rapide |
   | `agent` | agents métier | toolCalling, structuredOutput, streaming |
   | `vision` | photo de panne (3.1), bon de livraison (3.5), inspection de chambre (3.6) | vision, structuredOutput |
   | `judge` | LLM-as-judge des évals, notation des quiz (1.2) | structuredOutput ; **fournisseur différent de `agent`** de préférence |
   | `embedding` | RAG, cache sémantique | embeddings |
   | `rerank` | reclassement des passages du RAG | voir point 6 |
   | `stt` | transcription vocale (1.2 à l'oral, 1.3, 3.4) | audio → texte |

4. **Profils** (sélection par `LLM_PROFILE`, **défaut `free`**, surcharge possible par rôle). Les
   IDs sont des exemples à vérifier dans chaque console au moment de la phase 0 :

   | Rôle | `free` (défaut) | `local` (hors ligne) | `mixed` (démo AWS) | `bedrock` |
   |---|---|---|---|---|
   | router | groq:openai/gpt-oss-120b | ollama:qwen3 | groq:openai/gpt-oss-120b | bedrock:claude (modèle rapide) |
   | agent | google:gemini-3.5-flash-lite | ollama:qwen3 | bedrock:claude | bedrock:claude |
   | vision | google:gemini-3.8-flash | ollama:llava | bedrock:claude | bedrock:claude |
   | judge | groq:openai/gpt-oss-120b | ollama:qwen3 | groq:openai/gpt-oss-120b | groq:openai/gpt-oss-120b |
   | embedding | mistral:mistral-embed | ollama:nomic-embed-text | mistral:mistral-embed | mistral:mistral-embed |
   | rerank | google:gemini-3.5-flash-lite | local (cross-encoder) ¹ | google:gemini-3.5-flash-lite | google:gemini-3.5-flash-lite |
   | stt | groq:whisper-large-v3 | local (whisper.cpp) ¹ | groq:whisper-large-v3 | groq:whisper-large-v3 |
   | fallback agent | google:gemini-3.8-flash → mistral:ministral-8b-latest → groq ² → openrouter:google/gemma-4-31b-it:free | — | google:gemini-3.5-flash-lite → groq ² | google:gemini-3.5-flash-lite |
   | fallback router | google:gemini-3.5-flash-lite → mistral:ministral-8b-latest | — | google:gemini-3.5-flash-lite | groq:openai/gpt-oss-120b |

   Les rôles `vision`, `judge` et `rerank` n'ont pas de chaîne de repli par défaut ; elle se
   déclare dans `.env` (`LLM_VISION_FALLBACKS`, `LLM_JUDGE_FALLBACKS`, `LLM_RERANK_FALLBACKS`).
   `embedding` et `stt` n'en ont jamais : des vecteurs de deux modèles ne sont pas comparables
   (point 8).

   ¹ Emplacement prévu, pas encore implémenté : sélectionné, il échoue au démarrage avec un
   message clair qui indique la phase prévue et l'alternative (`LLM_RERANK=none`,
   `LLM_STT=groq:…`). Le profil `local` n'est donc pas encore utilisable de bout en bout ; il
   n'est pas exigé par l'acceptation des phases (profil `free`).
   ² Groq n'est essayé que si le prompt tient dans `GROQ_MAX_PROMPT_TOKENS` (8 000 tokens/min
   en offre gratuite) ; sinon le limiteur le saute et passe au suivant.

   Le profil `local` utilise l'Ollama **natif** du Mac (`OLLAMA_BASE_URL=http://localhost:11434`),
   pas un conteneur Docker : sur macOS, Docker n'a pas accès au GPU (Metal).

   Dans toutes les chaînes, un fournisseur **sans clé** est retiré de la chaîne au démarrage,
   avec un avertissement affiché par `pnpm llm:check`. Seule l'absence de clé du fournisseur
   **principal** d'un rôle est une erreur.

5. **Couverture gratuite** — chaque fonctionnalité fonctionne avec le profil `free` :

   | Fonctionnalité | Besoin | Gratuit avec |
   |---|---|---|
   | 1.1 Assistant procédures | agent, embedding, rerank | Gemini Flash-Lite, Mistral (embeddings) |
   | 1.2 Formation | agent, judge, stt | Gemini Flash-Lite, Groq, Groq Whisper |
   | 1.3 Interprète | router, stt, synthèse vocale | Groq, Groq Whisper, API Web Speech du navigateur |
   | 2.1 Briefing · 2.2 Avis · 2.3 Surbooking | agent (outils MCP) | Gemini Flash-Lite, fallback Gemini Flash |
   | 3.1 Pannes en photo | vision | Gemini |
   | 3.2 Stocks · 3.3 Anti-gaspillage | agent (prévision calculée en code) | Gemini Flash-Lite |
   | 3.4 Rapport vocal | stt, agent (outils MCP) | Groq Whisper, Gemini Flash-Lite |
   | 3.5 Livraison · 3.6 Inspection | vision (sortie structurée) | Gemini |
   | 4.1 Tableau de bord · 4.2 Text-to-SQL · 4.3 Rapport hebdo | agent (chiffres en code) | Gemini Flash-Lite ; PDF et SMTP sans IA |
   | 5.1 Audit · 5.2 Agent tiers | agent, router | Gemini Flash-Lite, Groq |
   | 5.3 Copilote dans les assistants IA | aucun LLM côté projet (l'assistant de l'utilisateur raisonne) | gratuit (Claude Desktop) |
   | 6.1 Orchestrateur | router (classification courte) | Groq, repli Gemini |
   | 6.2 Agents proactifs | bus d'événements | local (Postgres/BullMQ), pas d'EventBridge requis |
   | 6.3 Mémoire des corrections | stockage | Postgres, pas d'AgentCore Memory requis |
   | 6.4 Routage et cache | router, embedding | Groq, Mistral |
   | 6.5 Garde-fous | router | Groq (Bedrock Guardrails seulement en option) |
   | 6.6 Évals | judge | Groq (fournisseur différent de l'agent) |
   | 6.7 Hors ligne · 6.8 Salle de contrôle | aucun appel LLM supplémentaire | — |
   | 6.9 Interface générative | agent (sortie structurée) | Gemini Flash-Lite |

   AWS (Bedrock, AgentCore, EventBridge) n'apporte rien d'indispensable : c'est la vitrine
   « production » optionnelle de la phase 4.
6. **Reranking sans fournisseur payant** : le rôle `rerank` est un rôle à part entière, avec
   son propre modèle (`LLM_RERANK=fournisseur:modèle`). Dans le profil `free`, c'est
   `google:gemini-3.5-flash-lite`, qui reclasse les 20 meilleurs passages en une seule requête
   (sortie structurée : ids triés). Ce n'est **pas** le rôle `router` : Groq est limité à
   8 000 tokens/min, trop peu pour 20 passages, et chez Google le quota gratuit est compté **par
   modèle**, donc le reranking sur Flash-Lite ne consomme pas le quota de la vision et du juge
   (Flash). `rerank=local` (cross-encoder exécuté en Node avec transformers.js, gratuit et hors
   ligne) est un emplacement prévu, pas encore implémenté (erreur claire) ; `rerank=none`
   désactive l'étape. Tout autre fournisseur de reranking s'ajoute comme un fournisseur de plus.
7. **Économie des quotas gratuits**
   - **Limiteur de débit côté client** par fournisseur (requêtes/min, tokens/min, requêtes/jour,
     configurables dans `.env`) : on attend plutôt que de se faire refuser. Le compteur de quota
     consommé alimente l'écran « Modèles ».
   - **Limites connues du limiteur** : la limite par jour est vérifiée avant l'incrément du
     compteur Redis, donc des appels simultanés peuvent la dépasser légèrement ; la fenêtre par
     minute est propre à chaque process, donc l'API et le worker ensemble peuvent dépasser une
     limite de 5 req/min (Gemini Flash). Un contrôle-et-incrément atomique dans Redis est prévu à
     l'arrivée du worker (phase 8).
   - **Quota restant, avec sa source** (affiché par `pnpm llm:check` et l'écran « Modèles ») :
     en-têtes de réponse pour Groq (`x-ratelimit-remaining-requests` = requêtes restantes **par
     jour**, `x-ratelimit-remaining-tokens` = tokens restants **par minute**) et Mistral
     (`x-ratelimit-{limit,remaining}-req-minute` et `-tokens-minute`, observés en réponse ; la
     doc ne cite que `X-RateLimit-Remaining`) ; les limites lues dans les en-têtes resserrent
     celles du limiteur, et une limite de 0 fait sauter le modèle ; compteur local pour Google et
     OpenRouter, qui ne renvoient pas ces en-têtes. Le compteur local est stocké dans Redis (une
     clé par fournisseur, par modèle et par jour) pour être partagé entre l'API, le worker et les
     scripts, avec un repli en mémoire si Redis ne répond pas.
   - **Budget de prompt pour Groq** : avant un appel, le nombre de tokens du prompt est estimé ;
     au-delà de `GROQ_MAX_PROMPT_TOKENS`, Groq est sauté dans la chaîne (pas de 429 provoqué).
   - **Résilience** : retry avec backoff exponentiel sur 429/5xx, puis bascule sur la chaîne de
     fallback du rôle (`withFallbacks`), qui passe d'un fournisseur gratuit à un autre. Chaque
     bascule est loggée et taguée dans Langfuse.
   - **Pas de retry sur un quota journalier minuscule** : si le limiteur connaît un quota
     ≤ 100 requêtes/jour pour le modèle (`SCARCE_DAILY_QUOTA`, ex. `gemini-3.8-flash` à 20), une
     erreur 5xx ou réseau n'est pas réessayée (Google compte aussi les requêtes en échec) : on
     passe directement au modèle suivant de la chaîne ; les 429 gardent leur règle.
   - **Enregistrement / rejeu** (`LLM_RECORD_MODE`) : `record` stocke les réponses réelles sur
     disque (clé = hash du rôle, du modèle et des messages) ; `replay` les rejoue sans réseau.
     Utilisé pour les tests e2e, la CI et les démos hors connexion.
   - **Évals** : complètes en local ; la CI rejoue les réponses enregistrées (aucune clé
     nécessaire) ; `pnpm evals:smoke` réel (≤ 20 appels) seulement en déclenchement manuel.
   - **Cache sémantique** (point 10).
8. **Embeddings stables** : changer de modèle d'embeddings change les vecteurs. La collection
   Qdrant est nommée d'après le modèle (`standards__mistral-embed`) ; changer d'embedding
   déclenche une réindexation explicite (`pnpm rag:reindex`), jamais silencieuse. On garde le
   même modèle d'embeddings en dev et en démo.
9. **Garde-fous indépendants du fournisseur** : détection d'injection de prompt (règles +
   classifieur gratuit `meta-llama/llama-prompt-guard-2-86m` chez Groq, ou le rôle `router` en
   repli) et masquage PII avant tout appel. Bedrock Guardrails
   s'ajoute en surcouche quand le profil utilise Bedrock.
10. **Cache sémantique** : avant un appel, la question est comparée (embeddings, seuil de
    similarité configurable) aux questions déjà servies pour le même hôtel et la même
    fonctionnalité. Cache uniquement sur les fonctionnalités sans données personnelles (1.1, 4.2
    agrégé, 5.1) ; invalidation quand les documents sources changent. Le coût évité est tagué
    dans Langfuse.
11. **Routage de complexité** : le rôle `router` classe chaque demande (simple / complexe).
    Une demande simple est servie par le rôle `router` ; une demande complexe par le rôle
    `agent`. Seuil et règle configurables, chaque décision tracée pour mesurer qualité et coût
    évité.
12. **Observabilité** : le SDK JS de Langfuse (v4) repose sur OpenTelemetry (`NodeSDK` +
    `LangfuseSpanProcessor`, puis `CallbackHandler` de `@langfuse/langchain`). Toute cette
    configuration vit dans `packages/llm/src/tracing.ts`, qui exporte `initTracing()` (appelée
    une fois au démarrage de chaque process serveur : API, worker, scripts ; jamais dans le web ni
    le mobile), et `shutdownTracing()` pour vider les traces en fin de script. Sans clé Langfuse,
    le traçage est désactivé sans erreur. L'échantillonnage (`LANGFUSE_SAMPLE_RATE`) passe par
    `TraceIdRatioBasedSampler`. ESLint interdit `@langfuse/*` et `@opentelemetry/*` ailleurs.
    Chaque trace Langfuse porte `provider`, `model`, `role`, `profile`,
    `feature`, `hotel`, `cache` (hit/miss), `fallback` (oui/non). Le coût est calculé à partir
    d'une table de prix par modèle (0 pour les offres gratuites, prix « catalogue » affiché à
    titre indicatif pour mesurer les économies).
13. **Tests** : un fournisseur `fake` (réponses scriptées) pour les tests unitaires ; aucun
    appel réseau en CI hors `evals:smoke`. Le test de contrat commun (point 14) appelle les vrais
    fournisseurs **en local seulement** : chaque fournisseur sans clé est ignoré (test marqué
    « skipped », pas en échec) ; en CI, il tourne avec le fournisseur `fake` et en mode `replay`.
14. **Ajouter un fournisseur** = un fichier dans `providers/` (fabrique + capacités + limites
    par défaut), une entrée dans le registre, sa clé dans `.env.example`, et un test de contrat
    commun à tous les fournisseurs (appel simple, appel d'outil, sortie structurée, streaming).

15. **Limites gratuites connues (novembre 2026, à revérifier dans chaque console)** — elles
    fixent les valeurs par défaut du limiteur :

    | Fournisseur | Modèle | Limite gratuite | Remarque |
    |---|---|---|---|
    | Mistral (formule « Gratuit », sans pay-as-you-go) | ~10 $ d'usage API inclus par mois ; **pas d'accès à `mistral-large`** (403 `tier_not_allowed`), 0 req/min sur `mistral-small` et `-medium` ; `ministral-8b` : **2 req/min**, 40 000 tokens/min ; `mistral-embed` : 60 req/min | **mesuré** ; au-delà des 10 $ les appels sont refusés, jamais facturés tant que le pay-as-you-go reste désactivé ; données utilisables pour l'entraînement |
    | Groq | openai/gpt-oss-120b | 30 req/min, 1 000 req/jour, **8 000 tokens/min**, 200 000 tokens/jour | 8 k tokens/min : réserver Groq aux prompts courts (routage, classification) |
    | Groq | whisper-large-v3(-turbo) | 20 req/min, 2 000 req/jour, 7 200 s d'audio/h | transcription gratuite |
    | Google AI Studio | gemini-3.8-flash | **5 req/min, 20 req/jour** | **mesuré** (429 QuotaFailure) ; les réponses 503 « high demand » consomment aussi le quota |
    | Google AI Studio | gemini-3.5-flash-lite, Gemini Embedding 2 | ~10 req/min, ~1 500 req/jour annoncés | non mesuré : à confirmer par `pnpm llm:check` ; quota compté par modèle ; données utilisées pour l'entraînement |
    | OpenRouter | modèles `:free` | 20 req/min, 50 req/jour | secours seulement |

    Conséquence : le rôle `agent` (prompts longs du RAG) va sur Gemini Flash-Lite, le seul modèle
    gratuit mesuré qui accepte des prompts longs avec un quota utilisable ; Gemini Flash (20
    req/jour) est réservé à la vision, où la qualité compte et l'usage est rare ; le juge passe
    sur Groq (prompts courts, fournisseur différent de l'agent) ; Mistral ne garde que les
    embeddings et un repli `ministral-8b`. Groq sert aussi au routage, à la classification
    d'injection et à la transcription, seulement pour les prompts courts. `agent` et `rerank`
    partagent le quota de Flash-Lite : à surveiller. Les
    évals complètes se font en local avec le limiteur, et sont enregistrées (`record`) pour être
    rejouées.

## Conséquences
- + Tout le projet tourne gratuitement ; la démo sur Claude est un changement de config.
- + `pnpm evals:bench` compare qualité, latence et coût par fournisseur : un argument concret
  en entretien.
- − Les prompts doivent rester génériques (pas d'astuce propre à un modèle).
- − Les offres gratuites peuvent utiliser les données pour l'entraînement : acceptable ici
  uniquement parce que toutes les données sont fictives.
- − Les quotas gratuits ralentissent les évals complètes : on les lance en local, avec le
  limiteur de débit, et on enregistre les réponses.
