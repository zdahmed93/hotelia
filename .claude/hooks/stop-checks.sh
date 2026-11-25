#!/bin/bash
# Stop: typecheck + related Vitest tests when TypeScript files changed since the last green run.
# Exit 2 keeps Claude working with stderr as the reason. apps/mobile (Jest) is not covered here.
input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0

cd "$CLAUDE_PROJECT_DIR" || exit 0

files=()
while IFS= read -r f; do
  [ -f "$f" ] && files+=("$f")
done < <(
  { git diff --name-only HEAD; git ls-files --others --exclude-standard; } 2>/dev/null |
    grep -E '\.(ts|tsx|mts|cts)$' | grep -v '^apps/mobile/' | sort -u
)
[ ${#files[@]} -eq 0 ] && exit 0

# Skip when nothing changed since the last green run (e.g. a turn that only answered a question).
stamp="${TMPDIR:-/tmp}/hotelia-last-green"
hash=$(cat "${files[@]}" | shasum | cut -d' ' -f1)
[ -f "$stamp" ] && [ "$(cat "$stamp")" = "$hash" ] && exit 0

if ! out=$(pnpm -s typecheck 2>&1); then
  printf 'Typecheck failed, fix it before finishing:\n%s\n' "$(printf '%s' "$out" | tail -40)" >&2
  exit 2
fi
if ! out=$(pnpm -s exec vitest related --run "${files[@]}" 2>&1); then
  printf 'Tests failed, fix them before finishing (Postgres must run for integration tests):\n%s\n' \
    "$(printf '%s' "$out" | tail -60)" >&2
  exit 2
fi

echo "$hash" >"$stamp"
exit 0
