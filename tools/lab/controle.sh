#!/usr/bin/env bash
# Le temoin SANS livre, dans exactement la meme configuration que matchs.sh: memes ouvertures,
# meme graine, meme budget. La reference de 77,3 % a ete mesuree plus tot dans la session, avant
# que la regle de nulle par repetition et la correction du comptage des nulles n'entrent -- la
# comparer directement au resultat d'aujourd'hui ne prouverait rien. Celle-ci se compare.
cd "$(dirname "$0")"
L=controle.log; : > $L
echo "=== A. Ishtar 3200 SANS livre (temoin) ===" | tee -a $L
for i in 0 1 2 3; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=0 VISITS=3200 PAIRS=32 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node qmatch.js > cA_$i.log 2> cA_$i.err & done
wait; cat cA_*.log | tee -a $L
echo "" | tee -a $L
echo "=== C. Ishtar 50000 SANS livre (temoin) ===" | tee -a $L
for i in 0 1; do F=$((i*8)); T=$(((i+1)*8))
  BOOK=0 VISITS=50000 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 nohup node qmatch.js > cC_$i.log 2> cC_$i.err & done
wait; cat cC_*.log | tee -a $L
echo "=== fini ===" | tee -a $L
