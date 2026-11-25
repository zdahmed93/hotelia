---
name: write-adr
description: Rédige un ADR (décision d'architecture) dans docs/adr/ au format de l'ADR 0001, avec numérotation automatique. À utiliser pour toute décision d'architecture notable.
argument-hint: <sujet de la décision, ex. bus d'événements BullMQ>
---

Rédige un ADR court, en français, pour la décision : **$ARGUMENTS**.

ADR existants (déjà relevés) :

```
!`ls docs/adr`
```

1. **Numéro** : prends le plus grand numéro ci-dessus + 1, sur quatre chiffres (`0002`, `0003`…).
   Nom du fichier : `docs/adr/NNNN-<slug>.md`, slug court en kebab-case, en français, sans
   accents (comme `0001-llm-multi-fournisseur.md`). Si le dossier est vide, commence à `0001`.
2. **Avant d'écrire** : relis `docs/adr/0001-llm-multi-fournisseur.md` (format et ton), les
   passages de CLAUDE.md, `docs/SPEC.md` et `docs/ROADMAP.md` qui touchent le sujet, et le code
   concerné. Si la décision contredit un ADR existant, dis-le et propose de passer l'ancien en
   « remplacé par l'ADR NNNN » plutôt que de le réécrire. S'il manque une information pour
   trancher (choix pas encore fait, chiffre non mesuré), demande-la au lieu de l'inventer.
3. **Format** (titres exacts) :

   ```markdown
   # ADR NNNN — <Titre court>

   Statut : proposé | accepté | remplacé par l'ADR NNNN. <Date du jour, en toutes lettres>, phase N.

   ## Contexte
   - Le besoin, les contraintes du projet (gratuit d'abord, Expo Go, ARM64, aucune donnée
     réelle…), ce qui a été mesuré.

   ## Décision
   1. Ce qu'on fait, en points numérotés, concrets (paquets, fichiers, config).

   ## Alternatives envisagées
   - **<Option>** : ce qu'elle apporte ; pourquoi elle n'a pas été retenue.

   ## Conséquences
   - + Bénéfice.
   - − Coût ou limite, et comment on le contient.
   ```

4. Statut `proposé` par défaut ; `accepté` seulement si je l'ai validé dans la conversation.
   Faits vérifiables uniquement (limites mesurées, versions vérifiées avec Context7) ; marque
   « non mesuré » ce qui ne l'est pas.
5. Termine en donnant le chemin du fichier créé, les autres documents à mettre à jour (CLAUDE.md,
   SPEC, README via `docs-writer`) et un message de commit, par ex.
   `docs(adr): add ADR NNNN <sujet>`. Je commite moi-même.
