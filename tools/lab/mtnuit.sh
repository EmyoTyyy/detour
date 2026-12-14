#!/usr/bin/env bash
# Surveillant pour la validation du terme. Meme regle que les autres: PID en fichier, kill -0.
# Un shard qui meurt est relance sur la MEME graine: ses positions sont son travail, et murtest
# reecrit son fichier a chaque desaccord, donc rien n'est perdu de definitif.
cd "$(dirname "$0")"
ETAT=mtnuit_etat.log
horo() { date '+%H:%M:%S'; }
vivant() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }
fini() { [ -s "mt_$1.log" ] && grep -q "desaccords" "mt_$1.log"; }
lancer() {
  local i=$1
  SEED=$((900 + i * 13)) PARTIES=4 K=40 SORTIE=murtest_$i.json \
    nohup node murtest.js > mt_$i.log 2> mt_$i.err &
  echo $! > mt_$i.pid
  echo "$(horo)  slot $i relance, pid $(cat mt_$i.pid)" >> $ETAT
}
echo "=== $(horo) surveillant validation demarre ===" >> $ETAT
# adopter les quatre deja lances
i=0; for p in $(ps -o pid=,args= -C node | grep "[m]urtest.js" | awk '{print $1}'); do echo $p > mt_$i.pid; i=$((i+1)); done
while true; do
  [ -f STOP_NUIT ] && { echo "$(horo)  STOP_NUIT, arret" >> $ETAT; break; }
  reste=0
  for i in 0 1 2 3; do
    fini $i && continue
    reste=$((reste + 1))
    vivant mt_$i.pid || { echo "$(horo)  slot $i mort" >> $ETAT; lancer $i; }
  done
  n=$(cat murtest_*.json 2>/dev/null | python3 -c "
import sys,json,glob
t=0
for f in glob.glob('murtest_*.json'):
    try: t+=len(json.load(open(f))['cas'])
    except Exception: pass
print(t)" 2>/dev/null || echo 0)
  echo "$(horo)  desaccords recoltes: $n   shards restants: $reste" >> $ETAT
  [ "$reste" -eq 0 ] && break
  sleep 120
done
echo "=== $(horo) validation terminee ===" >> $ETAT
cat mt_*.log >> $ETAT
