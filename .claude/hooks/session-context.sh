#!/bin/bash
# SessionStart (startup, resume, clear, compact): plain stdout is added to Claude's context.
cd "$CLAUDE_PROJECT_DIR" || exit 0

echo "Branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null) (work happens on main; the developer commits)"
echo "Last commits:"
git log --oneline -5 2>/dev/null

changes=$(git status --porcelain 2>/dev/null)
if [ -n "$changes" ]; then
  echo "Uncommitted changes (not committed yet by the developer):"
  printf '%s\n' "$changes" | head -30
else
  echo "Working tree clean."
fi

# Active Spec Kit feature: .specify/feature.json (machine-local), otherwise the latest specs/NNN-*
# folder whose tasks.md still has an open task.
dir=""
if [ -f .specify/feature.json ]; then
  dir=$(sed -n 's/.*"feature_directory"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' .specify/feature.json)
  dir=${dir#"$PWD"/}
fi
if [ -z "$dir" ] || [ ! -d "$dir" ]; then
  dir=""
  for d in $(ls -d specs/[0-9]*-*/ 2>/dev/null | sort -r); do
    if [ -f "$d/tasks.md" ] && grep -qE '^- \[ \]' "$d/tasks.md"; then dir=${d%/}; break; fi
  done
fi

if [ -n "$dir" ]; then
  echo "Active spec: $dir — $(head -n 1 "$dir/spec.md" 2>/dev/null | sed 's/^# *//')"
  artifacts=$(cd "$dir" && ls spec.md plan.md research.md data-model.md tasks.md 2>/dev/null | tr '\n' ' ')
  echo "Artifacts: $artifacts"
  if [ -f "$dir/tasks.md" ]; then
    done_count=$(grep -cE '^- \[[xX]\]' "$dir/tasks.md")
    open_count=$(grep -cE '^- \[ \]' "$dir/tasks.md")
    echo "Tasks: $done_count done, $open_count open. Next open tasks:"
    grep -E '^- \[ \]' "$dir/tasks.md" | head -5
  fi
else
  echo "No active spec: next one comes from docs/ROADMAP.md through /speckit-specify."
fi

echo "Reminders: the constitution (.specify/memory/constitution.md) prevails; never run git write"
echo "commands; stop after each stable task or group of tasks with the file list and a commit message."
