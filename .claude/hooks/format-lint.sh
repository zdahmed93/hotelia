#!/bin/bash
# PostToolUse(Edit|Write): format the edited file with Prettier, report ESLint errors to Claude.
# Exit 2 sends stderr back to Claude (the edit itself is already done).
file=$(jq -r '.tool_input.file_path // ""')

case "$file" in "$CLAUDE_PROJECT_DIR"/*) ;; *) exit 0 ;; esac
case "$file" in */node_modules/*|*/generated/*|*/.env*|*/pnpm-lock.yaml) exit 0 ;; esac
[ -f "$file" ] || exit 0

cd "$CLAUDE_PROJECT_DIR" || exit 0
pnpm -s exec prettier --write --ignore-unknown --log-level warn "$file" >/dev/null 2>&1

case "$file" in
  *.ts|*.tsx|*.mts|*.cts|*.js|*.mjs|*.cjs)
    if ! out=$(pnpm -s exec eslint --no-warn-ignored "$file" 2>&1); then
      printf 'ESLint errors in %s:\n%s\n' "$file" "$out" >&2
      exit 2
    fi
    ;;
esac
exit 0
