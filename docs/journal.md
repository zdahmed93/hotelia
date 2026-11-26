# Journal des incréments

Une ligne par incrément commité, la plus récente en bas :
`- AAAA-MM-JJ · phase N, incrément K · résumé · <hash>`.

## Phase 0 — Fondations + couche LLM multi-fournisseur
- 2026-11-24 · phase 0, incrément 1 · monorepo pnpm + Turborepo, TS strict, ESLint, Prettier, Vitest ; décisions de la phase · `83a49d5`
- 2026-11-24 · phase 0, incrément 2 · couche LLM multi-fournisseur : fallbacks, limiteur, enregistrement / rejeu, traçage · `60e01c9`
- 2026-11-24 · phase 0, incrément 3 · Docker Compose, schéma Drizzle, seed des comptes de démo · `c865f42`
- 2026-11-24 · phase 0, incrément 4 · API NestJS : JWT, rotation du refresh token, RBAC, limiteur sur /auth · `2b53a4c`
- 2026-11-24 · phase 0, incrément 5 · client d'API typé et app web Next.js avec connexion · `4d659ba`
- 2026-11-24 · phase 0, incrément 6 · CI GitHub Actions (format, lint, typecheck, tests, contrat d'API, build web) · `5be02ec`
- 2026-11-24 · phase 0, corrections de revue · durcissement API, web et LLM, README bilingue, ROADMAP cochée · `ba5551f`…`da17233`, PR #1

## Phase 1 — Données fictives
- 2026-11-24 · phase 1, incrément 1 · paquet fixtures déterministe, marques et hôtels, seed à 5 comptes · `6781140`
- 2026-11-24 · phase 1, hors plan · `E2E_SLOW_MO` pour regarder les e2e en mode visible · `10f883a`
- 2026-11-25 · phase 1, incrément 2 · membres, chambres, réservations avec surbooking, disponibilités, objets trouvés · `414bbc1`
- 2026-11-25 · phase 1, hors plan · outillage Claude Code : hooks (garde git, format/lint, typecheck/tests), CLAUDE.md allégé, suivi des phases · `776ea46`
- 2026-11-25 · phase 1, hors plan · commandes converties en skills (`/relecture`, `/phase` manuel), skill `/write-adr`, backlog `docs/outillage-claude-code.md` · `793d782`
- 2026-11-25 · phase 1, incrément 3 · 300 avis (6 piégés, avis de Mme Martin, vérité terrain à part), 40 tickets, fournisseurs, produits, stocks, commandes validées · `1079e21`
- 2026-11-25 · phase 1, incrément 4 · météo simulée (J−365 à J+7), 365 petits-déjeuners par hôtel avec gaspillage en kg et en euros ; une prévision simple bat la moyenne sur 28 jours (rapport d’erreur ~0,6) · `5c6cc8d`
- 2026-11-25 · phase 1, incrément 5 · 36 fiches hôtel (site de la marque, app d’assistant IA, moteur de recherche), 13 incohérences injectées sur 6 hôtels, vérité terrain par hôtel · `4ac632d`
- 2026-11-25 · phase 1, incrément 6 · 15 PDF de procédures (pdfkit, octets reproductibles), carte de chambre perdue en page 12, checklists de chambre par marque, note de service piégée à part · `4d140cc`
- 2026-11-25 · phase 1, incrément 7 · 4 bons de livraison en PNG (2 avec écarts, 1 piégé), 20 rapports vocaux FR/EN/ES/PT avec actions attendues, 6 audios macOS committés · `6afd3b2`
- 2026-11-25 · phase 1, incrément 8 · 4 photos de pannes et 6 photos de chambres (Pexels, sans métadonnées) avec réponses attendues, LICENSES.md · `a8e22c0`
- 2026-11-25 · phase 1, incrément 9 · surbooking J+3 cohérent (plus de single chez Marc), contrôle des types réservés, tests d'intégrité, tris indépendants de la langue, bons datés de J0 · `840ef9b`
- 2026-11-25 · phase 1, incrément 10 · écriture atomique de generated/, point d'entrée léger @hotelia/fixtures/catalog pour le seed, audios et photos copiés dans generated/, manifeste des audios · `c507075`
- 2026-11-25 · phase 1, incrément 11 · étiquette unique des 8 pièges (passage injecté, sorties interdites calculées), écart dans le bon piégé, vérité terrain sous generated/eval/, règle ESLint fixtures · `2d8a5a7`
- 2026-11-25 · phase 1, fin de phase · relecture, test de sécurité et critères d'acceptation passés, ROADMAP et README bilingue à jour, e2e verts · `9f9db4e`
- 2026-11-25 · phase 2, incrément 1 · ADR 0002 (dense Mistral + BM25 de Qdrant), packages/rag : texte des PDF par page, en-têtes retirés, passages par phrases (54 passages) · `487b922`
- 2026-11-25 · phase 2, incrément 2 · indexation Qdrant (dense Mistral + BM25 de Qdrant FR/EN/ES), idempotente, documents modifiés ou retirés remplacés, `pnpm rag:reindex` · `dcd995a`
