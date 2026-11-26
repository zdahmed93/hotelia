---
name: phase
description: Démarre une phase de la roadmap (plan d'abord, puis implémentation avec les sous-agents)
argument-hint: <numéro de phase>
disable-model-invocation: true
---

Nous travaillons sur la **phase $ARGUMENTS** de `docs/ROADMAP.md`, dans le cadre de `docs/SPEC.md`
et des scénarios de `docs/FONCTIONNALITES.md` (les numéros entre crochets de la phase renvoient
aux fonctionnalités). Lis ces trois documents avant tout.

1. Si `/preflight $ARGUMENTS` n'a pas été lancé dans cette session, fais d'abord ses vérifications
   (`.agents/skills/preflight/SKILL.md`) et arrête-toi s'il reste un point « à corriger ».
   Relis ensuite AGENTS.md (et CLAUDE.md sous Claude Code), la phase $ARGUMENTS et le code existant concerné. Vérifie avec Context7 la
   documentation à jour des librairies que la phase utilise.
2. Propose un plan court : fichiers à créer ou modifier, ordre, tests et évals prévus, **quels
   sous-agents tu vas utiliser et pour quoi** (voir « Sous-agents » dans CLAUDE.md), questions
   ouvertes, et le nom de branche à créer (`phase/NN-nom-court`). **Attends ma validation avant
   d'écrire du code** ; c'est moi qui crée la branche. Une fois le plan validé, écris-le dans
   `docs/phases/phase-NN.md` (NN sur deux chiffres) : principe, mes décisions, incréments en
   cases à cocher, étapes de fin de phase, critères d'acceptation. Ce fichier fait foi après un
   `/clear` ou une compaction ; mets-le à jour si le plan change avec mon accord.
3. Une fois validé, implémente en TDD par petits incréments. À chaque incrément stable,
   **arrête-toi** : liste les fichiers modifiés et propose un message de commit conventionnel en
   anglais ; je relis et je commite moi-même. Aucune commande git d'écriture, sous aucune forme
   (voir CLAUDE.md ; le hook `guard-git.sh` les bloque). Le hook Stop lance le typecheck et les
   tests liés aux fichiers modifiés : s'il échoue, corrige avant de t'arrêter. Quand je dis que
   c'est commité : coche l'incrément dans `docs/phases/phase-NN.md`, ajoute sa ligne à
   `docs/journal.md`, puis je ferai `/clear` avant l'incrément suivant.
   Délègue :
   - tout ce qui touche `packages/llm` → `llm-platform-engineer` ;
   - tout ce qui touche `apps/mobile` → `mobile-expo-specialist` ;
   - les évals des agents de la phase → `eval-designer` (skill `/eval`).
4. Avant de conclure (même enchaînement que le skill `/relecture`, sur le diff de la phase) :
   - `code-reviewer` sur le diff de la phase, puis `security-tester` si la phase touche un agent,
     un outil MCP, un prompt ou une entrée externe (avis, PDF, photo, voix) ; corrige ce qu'ils
     trouvent ;
   - `ui-checker` si la phase a modifié des écrans web ;
   - `acceptance-verifier` avec le numéro de phase ; corrige jusqu'à « ready ».
5. Coche alors les cases de la phase dans la ROADMAP et dans `docs/phases/phase-NN.md`, demande à `docs-writer` de mettre à jour
   le README, propose le titre et la description de la PR (que j'ouvre moi-même), et résume :
   ce qui est fait, ce que je dois vérifier à la main (notamment sur
   l'iPhone avec Expo Go), ce qui reste.
