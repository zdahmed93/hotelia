---
name: relecture
description: Relecture complète avant un commit important ou une PR (code, sécurité, et écrans si besoin)
---

Sur les changements en cours (`git diff` + `git diff --staged`) :
1. Lance le sous-agent `code-reviewer`.
2. Si les changements touchent un agent, un prompt, un outil MCP, l'API publique MCP, le
   text-to-SQL ou une entrée externe (avis, PDF, photo, voix), lance aussi `security-tester`.
3. Si des écrans web ont changé et que l'app tourne, lance `ui-checker` sur les parcours
   concernés.
Regroupe les retours par gravité, propose les corrections, et attends mon accord avant de les
appliquer s'il y a un choix à faire.
