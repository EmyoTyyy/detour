#!/usr/bin/env bash
# Un seul coup d'oeil sur la nuit.
cd "$(dirname "$0")"
echo "--- $(date '+%d/%m %H:%M') ---"
echo "ARBITRE (cible 1200 positions)"; tail -2 nuit2_etat.log 2>/dev/null | sed 's/^/   /'
for i in 0 1 2 3; do printf "   slot %d: " $i; p=$(cat bl_s$i.pid 2>/dev/null); kill -0 "$p" 2>/dev/null && echo "vivant ($p)" || echo "arrete"; done
echo "KA (32 paires)"; tail -2 kanuit_etat.log 2>/dev/null | sed 's/^/   /'
for i in 0 1 2 3; do printf "   slot %d: " $i; p=$(cat kn_$i.pid 2>/dev/null); kill -0 "$p" 2>/dev/null && echo "vivant ($p)" || echo "arrete"; done
echo "SURVEILLANTS"
for f in nuit2 kanuit; do printf "   %s: " $f; p=$(grep -o '[0-9]*' $f.pid 2>/dev/null | head -1); kill -0 "$p" 2>/dev/null && echo "vivant ($p)" || echo "ARRETE"; done
echo "RESULTATS KA"; grep -h "Path marque\|abandonnees" kn_*.log 2>/dev/null | sed 's/^/   /'
