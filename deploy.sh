#!/usr/bin/env bash
# Rebuild the public typography map and push updates to GitHub Pages.
# Does not edit about.md. Does not create posts.
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -d .git ]]; then
  echo "Not a git repository." >&2
  exit 1
fi

python3 build.py

if [[ -n "$(git status --porcelain)" ]]; then
  git add -A
  git status --short
  git commit -m "Update the living typography map"
  git push origin main
  echo "Pushed to GitHub Pages."
else
  echo "No changes to deploy."
fi
