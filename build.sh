#!/usr/bin/env bash
# Rebuild the public typography map from data/map.json and about.md.
# Does not publish or deploy.
set -euo pipefail
cd "$(dirname "$0")"
exec python3 build.py "$@"
