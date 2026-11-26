---
name: eval
description: Fait créer ou compléter les évaluations d'une fonctionnalité par le sous-agent eval-designer
argument-hint: <numéro et nom de fonctionnalité, ex. 2.3 surbooking>
---

Utilise le sous-agent `eval-designer` pour la fonctionnalité **$ARGUMENTS** :
- au moins 5 cas nominaux, 3 cas limites, 2 tentatives d'injection de prompt ;
- assertions déterministes quand c'est possible, sinon grille pour le rôle `judge` ;
- un sous-ensemble marqué `smoke` pour la CI ;
- lancer la suite (profil `free`, limiteur de débit actif, `LLM_RECORD_MODE=record` la première
  fois), rapporter le score, et proposer des corrections de prompt ou de code si des cas
  échouent — sans jamais modifier un cas pour le faire passer.
