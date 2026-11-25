#!/bin/bash
# PreToolUse(Bash): the developer runs git write commands himself (see CLAUDE.md).
# Defense in depth: permission prefix rules miss `pnpm exec git …`, `git -C …`, `sh -c '…'`.
# Exit 2 blocks the call and sends stderr back to Claude.
cmd=$(jq -r '.tool_input.command // ""')

git_opts='([[:space:]]+(-C|-c)[[:space:]]+[^[:space:]]+|[[:space:]]+--[a-z-]+(=[^[:space:]]+)?)*'
write='(add|commit|push|merge|rebase|reset|checkout|switch|restore|stash|tag|cherry-pick|revert|am|apply|clean|rm|mv|update-ref|filter-branch|worktree[[:space:]]+(add|remove|move|prune)|remote[[:space:]]+(add|remove|rename|set-url)|branch[[:space:]]+(-[dDmMcC]|--delete|--move|--copy|[^-[:space:]][^[:space:]]*))'

if printf '%s' "$cmd" | grep -Eq "(^|[^[:alnum:]_./-])git${git_opts}[[:space:]]+${write}([[:space:]]|\$)"; then
  echo "Blocked: git write command. The developer commits himself: propose the files and the commit message instead." >&2
  exit 2
fi

if printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_./-])gh[[:space:]]+(pr|release|repo[[:space:]]+(create|edit|delete|rename|archive|fork|sync)|api[[:space:]].*(-X|--method|-f|-F|--field|--raw-field|--input))([[:space:]]|$)'; then
  echo "Blocked: gh write command (pr, release, repo edit, api with a body). The developer runs it himself." >&2
  exit 2
fi

exit 0
