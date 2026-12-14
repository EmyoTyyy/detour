#!/usr/bin/env bash
# Deuxieme partie de la nuit: attendre la collecte, puis en tirer une conclusion.
cd "$(dirname "$0")"
while pgrep -f "[e]valscan.js" > /dev/null; do sleep 120; done
{
  echo ""
  echo "=== $(date +%H:%M) ou se trompe l evaluation de Path ==="
  node evalstat.js evalscan.json
} >> nuit.log 2>&1
