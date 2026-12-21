#!/usr/bin/env bash
# File the next-generation feature issues via the GitHub CLI.
#
#   gh auth login
#   ./scripts/file-next-issues.sh              # file them
#   ./scripts/file-next-issues.sh --dry-run    # print without filing
#
# NOTE: issues #6 and #7 already open on the tracker ('Clean legacy folders...'
# and 'Improve panel density...') are chore/UX work, not render/engine work —
# checked, no overlap with n01-n07 below.
set -euo pipefail
REPO="NeuralIO444/Kinetic_Curator"
DRY=""
[[ "${1:-}" == "--dry-run" ]] && DRY="echo [dry-run]"
cd "$(dirname "$0")/.."

for L in render engine research; do
  $DRY gh label create "$L" --repo "$REPO" --force >/dev/null 2>&1 || true
done

$DRY gh issue create --repo "$REPO" \
  --title "Render pipeline: lift quality caps at render time, not just pixels" \
  --label "enhancement" --label "render" \
  --body-file "bodies/n01.md"

$DRY gh issue create --repo "$REPO" \
  --title "Blend modes per shape (screen / multiply / overlay / plus-lighter)" \
  --label "enhancement" --label "render" \
  --body-file "bodies/n02.md"

$DRY gh issue create --repo "$REPO" \
  --title "Weighted asset selection — replace round-robin i % length" \
  --label "enhancement" --label "engine" \
  --body-file "bodies/n03.md"

$DRY gh issue create --repo "$REPO" \
  --title "Gradient shading pass — GLOSS vs FLAT" \
  --label "enhancement" --label "render" \
  --body-file "bodies/n04.md"

$DRY gh issue create --repo "$REPO" \
  --title "Accumulation buffer (HYPE BitmapCanvas-style trails)" \
  --label "enhancement" --label "research" \
  --body-file "bodies/n05.md"

$DRY gh issue create --repo "$REPO" \
  --title "Batch edition render — N seeds to disk" \
  --label "enhancement" --label "render" \
  --body-file "bodies/n06.md"

$DRY gh issue create --repo "$REPO" \
  --title "Global hue-rotate control" \
  --label "enhancement" --label "good first issue" \
  --body-file "bodies/n07.md"
