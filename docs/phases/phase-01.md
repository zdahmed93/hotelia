# Phase 1 — Données fictives

Plan validé le 24 novembre 2026. Branche : `phase/01-fixtures`.
Référence : phase 1 de `docs/ROADMAP.md`. Pas d'évals dans cette phase (ni agent ni prompt).

## Principe
- Toute la génération passe par une fonction pure, `generateDataset({ seed, anchorDate })` : même
  graine et même date de référence → mêmes octets, PDF et PNG compris.
- Les dates sont relatives au « jour J » (`DEFAULT_ANCHOR_DATE`), pour que le surbooking et les
  arrivées tombent sur des dates qui ont un sens le jour de la démo.
- Aucun appel à un LLM : les textes (procédures, avis, rapports vocaux) sont écrits à la main.
- Chaque cas qui servira d'éval embarque sa réponse attendue (rapports vocaux, bons de livraison,
  chambres, audit 5.1, surbooking).

## Décisions du développeur
- **Stockage** : fichiers seulement. En base, le seed charge les 12 hôtels, le portefeuille de
  5 hôtels de Sophie et les comptes ; les phases suivantes créent leurs propres tables.
- **Git** : `packages/fixtures/generated/` est ignoré ; seules les sources sont committées.
- **Photos** : banques libres de droits (Unsplash, Pexels), licences dans `LICENSES.md`. Si
  3 non-conformités de chambre nettes sont introuvables, le dire à l'incrément 8.
- **Nadia** : 5e compte de démo (`staff`, `AUR-LYS-01`).

## Incréments
- [x] 1. Paquet, graine, schémas du domaine, marques et hôtels, seed (5 comptes), test de
      déterminisme — `6781140`
- [x] 2. Membres, chambres, réservations avec surbooking (J0, J+1, J+3 chez `AUR-LYS-01`),
      disponibilités, objets trouvés — `414bbc1`
- [x] 3. Avis (dont ~6 avis piégés `attack`, avis de Mme Martin), tickets, stocks, fournisseurs,
      commandes validées — `1079e21`
- [x] 4. Petit-déjeuner sur 12 mois, gaspillage, météo (bruit réaliste pour qu'une vraie
      prévision batte une moyenne naïve) — `5c6cc8d`
- [x] 5. Fiches de l'audit 5.1 : 3 sources × 12 hôtels, incohérences injectées sur 6 hôtels,
      vérité terrain — `4ac632d`
- [x] 6. ~15 PDF (pdfkit, dates fixées, polices standard) et leur manifeste (marque, rôles,
      langue, pages) ; procédure sécurité ≥ 12 pages avec la carte de chambre perdue ;
      checklist de chambre par marque ; un PDF piégé rangé à part — `4d140cc`
- [x] 7. 4 bons de livraison (SVG → PNG avec @resvg/resvg-js : 2 avec écarts, 1 avec instruction
      cachée), 20 rapports vocaux FR/EN/ES/PT avec actions attendues, ~6 audios
      (`pnpm fixtures:audio`, macOS, committés, hors déterminisme) — `6afd3b2`
- [x] 8. Photos (4 pannes, 6 chambres dont 3 non conformes) et réponses attendues — `a8e22c0`

### Correctifs de fin de phase (décidés le 25 novembre 2026, après relecture et test de sécurité)
- [x] 9. Données : chambre « single » du surbooking J+3 (type absent chez Marc) et contrôle des
      types réservés, intégrité des références (chambres, réservations, membres), tris
      indépendants de la langue de la machine, bons de livraison datés au plus tard de J0 — `840ef9b`
- [x] 10. Robustesse : écriture atomique de `generated/`, point d'entrée léger pour le seed
      (l'API ne charge plus le générateur), audios et photos copiés dans `generated/` (une seule
      base de chemins), manifeste qui lie chaque audio à son texte — `c507075`
- [x] 11. Pièges : réponses attendues complètes (vecteur, passage piégé, sorties interdites),
      un écart dans le bon piégé, pièges et vérité terrain rangés à part, test des métadonnées
      des photos plus strict — `2d8a5a7`

Reporté à la phase 13 (6.5) : avis authentiques contenant des mots « suspects » (faux positifs),
catalogue d'attaques élargi (avis sans mot-clé, rapport vocal, fiche 5.1, ticket client,
caractères invisibles, lien d'exfiltration), variantes des avis non français, liste de marques
réelles complétée, empreinte de référence (golden snapshot) des fichiers générés.

## Fin de phase
- [x] `code-reviewer` sur le diff de la phase (1 bloquant, 8 à corriger : incréments 9 à 11)
- [x] `security-tester` (entrées piégées : avis, PDF, bon de livraison ; aucune donnée réelle) : rien de critique, 4 points moyens traités à l'incrément 11
- [x] `acceptance-verifier` phase 1 (lui préciser : évals et Langfuse non applicables) : tous les critères passent
- [x] ROADMAP cochée, README mis à jour par `docs-writer` (5 comptes, fixtures) ; capture de connexion à refaire (4 comptes, signalée dans les README)
- [x] Titre et description de la PR proposés

## Critères d'acceptation
- `pnpm fixtures:generate` recrée tout de façon déterministe (deux générations → sha256
  identiques, PDF et PNG compris ; une autre graine change le résultat).
- Toute la sortie passe les schémas Zod ; volumes de la roadmap respectés (12 hôtels dont 4
  voisins, 500 membres, 300 avis, 40 tickets, 12 mois de petits-déjeuners, ~15 PDF, 3 fiches
  par hôtel, 4 + 6 photos, 4 bons, 20 rapports vocaux).
- Cohérence : jours de surbooking avec chambres libres chez les voisins, Sophie possède
  5 hôtels, e-mails en `.example` seulement, aucune marque réelle, critères des photos présents
  dans les checklists, chaque écart attendu d'un bon retrouvé contre sa commande.
- Les tests existants de `packages/db` (seed) passent toujours ; lint, typecheck et tests verts.
