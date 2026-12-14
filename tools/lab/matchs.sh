#!/usr/bin/env bash
# Les trois matchs de la nuit, qui n'ont jamais tourne: les deux attentes se bloquaient l'une
# l'autre sur un pgrep qui matchait leur propre ligne de commande. Pas d'attente ici.
cd "$(dirname "$0")"
L=matchs.log; : > $L
echo "=== A. Ishtar 3200 AVEC livre (reference sans livre: 77,3 %) ===" | tee -a $L
for i in 0 1 2 3; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=1 VISITS=3200 PAIRS=32 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node qmatch.js > mA_$i.log 2> mA_$i.err & done
wait; cat mA_*.log | tee -a $L
echo "" | tee -a $L
echo "=== B. Ka 1 visite AVEC livre (reference: 59,4 %) ===" | tee -a $L
for i in 0 1; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=1 VISITS=1 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node kamatch.js > mB_$i.log 2> mB_$i.err & done
wait; cat mB_*.log | tee -a $L
echo "" | tee -a $L
echo "=== C. Ishtar 50000 AVEC livre (reference: 34,4 %) ===" | tee -a $L
for i in 0 1; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=1 VISITS=50000 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node qmatch.js > mC_$i.log 2> mC_$i.err & done
wait; cat mC_*.log | tee -a $L
echo "=== fini ===" | tee -a $L
