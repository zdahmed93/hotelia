#!/bin/bash
# SessionStart (startup, resume, clear, compact): plain stdout is added to Claude's context.
cd "$CLAUDE_PROJECT_DIR" || exit 0

echo "Branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
echo "Last commits:"
git log --oneline -3 2>/dev/null

changes=$(git status --porcelain 2>/dev/null)
if [ -n "$changes" ]; then
  echo "Uncommitted changes (not committed yet by the developer):"
  printf '%s\n' "$changes" | head -30
else
  echo "Working tree clean."
fi

# Current phase: the latest docs/phases/phase-NN.md that still has an unchecked increment,
# otherwise the first roadmap phase with an unchecked box.
current=""
for f in $(ls docs/phases/phase-*.md 2>/dev/null | sort -r); do
  if grep -q '^- \[ \]' "$f"; then current="$f"; break; fi
done
if [ -n "$current" ]; then
  echo "Current phase plan: $current — $(head -n 1 "$current" | sed 's/^# *//')"
  echo "Increments done:"
  grep '^- \[x\]' "$current" | head -20
  echo "Next increment: $(grep -m1 '^- \[ \]' "$current" | sed 's/^- \[ \] *//')"
else
  phase=$(awk '/^## Phase/{h=$0} /^- \[ \]/ && h {print h; exit}' docs/ROADMAP.md 2>/dev/null)
  [ -n "$phase" ] && echo "Current roadmap phase (no plan in docs/phases/): ${phase#\#\# }"
fi

if [ -f docs/journal.md ]; then
  echo "Journal (last entries):"
  grep '^- ' docs/journal.md | tail -n 5
fi

echo "Reminder: never run git write commands; stop at each stable increment with the file list and a commit message."
