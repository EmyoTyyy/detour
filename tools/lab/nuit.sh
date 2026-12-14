#!/usr/bin/env bash
# La nuit, en une seule chaine, pour que le matin ait des chiffres et pas des promesses.
#
# 1. attendre la fin du livre, le verifier
# 2. mesurer CE QUE LE LIVRE CHANGE, contre les adversaires ou Path a deja un chiffre de reference
# 3. tout ecrire dans nuit.log
#
# Les references d'aujourd'hui, sans livre: Ishtar 3200 -> 77,3 %, Ka 1 visite -> 59,4 %,
# Ishtar 50000 -> 34,4 %. C'est a elles que les resultats de cette nuit se comparent.
cd "$(dirname "$0")"
L=nuit.log
: > $L
dire() { echo "$@" | tee -a $L; }

dire "=== $(date +%H:%M) attente de la fin du livre ==="
while pgrep -f "[g]enbookishtar" > /dev/null; do sleep 60; done
dire "$(cat genbook3.log 2>/dev/null)"

dire ""
dire "=== verification du livre ==="
node -e "
global.window={}; global.performance={now:()=>Number(process.hrtime.bigint())/1e6};
const fs=require('fs');
eval(fs.readFileSync('../../rules.js','utf8'));
eval(fs.readFileSync('../../path/engine.js','utf8'));
require('../../path/bookplay.js');
const R=window.Rules,E=window.Engine,P=window.OpeningPlay;
const cles=Object.keys(P);
console.log('entrees : '+cles.length);
const s=R.createState({rows:9,cols:9,players:2}); const pos=E.fromRules(s);
const e=P[pos.hashLo+':'+pos.hashHi];
const a=e?E.toAction(pos,e[0]):null;
console.log('coup d ouverture : '+(a?(a.type==='wall'?('abcdefghi'[a.c]+(8-a.r)+a.orient):('abcdefghi'[a.to.c]+(9-a.to.r))):'(position de depart absente)'));
console.log('(doit etre e2, d1 ou f1 -- pas un mur)');
" 2>&1 | tee -a $L

dire ""
dire "=== A. Ishtar 3200 visites, AVEC livre (reference sans livre: 77,3 %) ==="
for i in 0 1 2 3; do
  F=$((i*8)); T=$(((i+1)*8))
  BOOK=1 VISITS=3200 PAIRS=32 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 \
    nohup node qmatch.js > nuitA_$i.log 2> nuitA_$i.err &
done
wait
cat nuitA_*.log | tee -a $L

dire ""
dire "=== B. Ka 1 visite, AVEC livre (reference sans livre: 59,4 %) ==="
for i in 0 1; do
  F=$((i*8)); T=$(((i+1)*8))
  BOOK=1 VISITS=1 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 \
    nohup node kamatch.js > nuitB_$i.log 2> nuitB_$i.err &
done
wait
cat nuitB_*.log | tee -a $L

dire ""
dire "=== C. Ishtar 50000 visites, AVEC livre (reference sans livre: 34,4 %) ==="
for i in 0 1; do
  F=$((i*8)); T=$(((i+1)*8))
  BOOK=1 VISITS=50000 PAIRS=16 FROM=$F TO=$T SEED=91 NODES=500000 MOVEMS=300000 \
    nohup node qmatch.js > nuitC_$i.log 2> nuitC_$i.err &
done
wait
cat nuitC_*.log | tee -a $L

dire ""
dire "=== $(date +%H:%M) fini ==="
