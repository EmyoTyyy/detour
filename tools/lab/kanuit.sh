#!/usr/bin/env bash
# Ka, maintenant que le banc tient la nuit. Memes regles que l'autre surveillant: des PID dans des
# fichiers, kill -0 pour les tester, jamais de pgrep sur un bout de ligne de commande.
#
# Chaque shard couvre une tranche de paires. Un shard qui meurt est relance sur la MEME tranche:
# contrairement au balayage d'arbitre, ici la tranche est le travail, et la refaire la termine.
cd "$(dirname "$0")"
ETAT=kanuit_etat.log
PAIRES=${PAIRES:-32}
SLOTS=4
horo() { date '+%H:%M:%S'; }
vivant() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }
fini()   { [ -s "kn_$1.log" ] && grep -q "Path marque" "kn_$1.log"; }

lancer() {
  local i=$1 f=$(( i * PAIRES / SLOTS )) t=$(( (i + 1) * PAIRES / SLOTS ))
  BOOK=0 VISITS=1 PAIRS=$PAIRES FROM=$f TO=$t SEED=91 NODES=500000 MOVEMS=300000 \
    nohup node kamatch.js > kn_$i.log 2> kn_$i.err &
  echo $! > kn_$i.pid
  echo "$(horo)  Ka slot $i (paires $f..$t) lance, pid $(cat kn_$i.pid)" >> $ETAT
}

echo "=== $(horo) surveillant Ka demarre, $PAIRES paires ===" >> $ETAT
for i in 0 1 2 3; do lancer $i; done

while true; do
  [ -f STOP_NUIT ] && { echo "$(horo)  STOP_NUIT, arret" >> $ETAT; break; }
  reste=0
  for i in 0 1 2 3; do
    if fini $i; then continue; fi
    reste=$((reste + 1))
    if ! vivant kn_$i.pid; then
      echo "$(horo)  slot $i mort sans resultat, relance" >> $ETAT
      lancer $i
    fi
  done
  echo "$(horo)  Ka: $((4 - reste))/4 shards termines" >> $ETAT
  [ "$reste" -eq 0 ] && break
  sleep 120
done
echo "=== $(horo) Ka termine ===" >> $ETAT
cat kn_*.log >> $ETAT
