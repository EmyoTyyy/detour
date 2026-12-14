#!/usr/bin/env bash
# Les deux mesures qui n'ont jamais abouti: Ka (connexion fermee deux fois) et le temoin sans
# livre contre Ishtar 50000 (panne DNS). Ka est joue dans les DEUX configurations, puisque la
# seule chose qu'on veuille savoir de lui est si le livre change quelque chose.
cd "$(dirname "$0")"
L=manquants.log; : > $L
echo "=== Ka 1 visite, SANS livre (reference annoncee: 59,4 %) ===" | tee -a $L
for i in 0 1; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=0 VISITS=1 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node kamatch.js > kS_$i.log 2> kS_$i.err & done
wait; cat kS_*.log | tee -a $L
echo "" | tee -a $L
echo "=== Ka 1 visite, AVEC livre ===" | tee -a $L
for i in 0 1; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=1 VISITS=1 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node kamatch.js > kA_$i.log 2> kA_$i.err & done
wait; cat kA_*.log | tee -a $L
echo "" | tee -a $L
echo "=== Ishtar 50000 SANS livre (temoin manquant) ===" | tee -a $L
for i in 0 1; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=0 VISITS=50000 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node qmatch.js > qS_$i.log 2> qS_$i.err & done
wait; cat qS_*.log | tee -a $L
echo "=== fini ===" | tee -a $L
