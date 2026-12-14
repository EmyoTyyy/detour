#!/usr/bin/env bash
# Surveillant de nuit. Il tient quatre balayages d'arbitre en vie et relance ce qui meurt.
#
# Les PID sont ecrits dans des fichiers et testes avec kill -0. PAS de pgrep sur un bout de ligne
# de commande: une boucle qui cherche son propre nom ne se termine jamais, et c'est exactement ce
# qui a bloque une nuit entiere la derniere fois.
#
# Un shard qui meurt est relance avec une graine NEUVE et un fichier NEUF: reprendre la meme
# graine rejouerait les memes parties et n'ajouterait rien. Le travail s'accumule donc meme si le
# serveur coupe la connexion toutes les dix minutes.
cd "$(dirname "$0")"
ETAT=nuit2_etat.log
CIBLE=${CIBLE:-1200}        # nombre de positions visees, tous fichiers confondus
SLOTS=${SLOTS:-4}
graine=700

horo() { date '+%H:%M:%S'; }
vivant() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }

total() {
  python3 - <<'PY' 2>/dev/null || echo 0
import json, glob
n=0
for f in glob.glob('blunder_*.json'):
    if f == 'blunder_tout.json': continue
    try: n += len(json.load(open(f))['cas'])
    except Exception: pass
print(n)
PY
}

lancer() {
  local slot=$1
  graine=$((graine + 1))
  SEED=$graine PARTIES=5 REF=50000 ADV=50000 NODES=500000 \
    SORTIE=blunder_s${slot}_g${graine}.json \
    nohup node blunder.js > bl_s${slot}.log 2> bl_s${slot}.err &
  echo $! > bl_s${slot}.pid
  echo "$(horo)  slot $slot relance, graine $graine, pid $(cat bl_s${slot}.pid)" >> $ETAT
}

echo "=== $(horo) surveillant demarre, cible $CIBLE positions ===" >> $ETAT

# Les quatre premiers tournent deja (lances a la main): on adopte leurs PID s'ils vivent.

while true; do
  [ -f STOP_NUIT ] && { echo "$(horo)  STOP_NUIT trouve, arret" >> $ETAT; break; }
  n=$(total)
  morts=0
  for i in $(seq 0 $((SLOTS - 1))); do
    if ! vivant bl_s${i}.pid; then morts=$((morts + 1)); fi
  done
  echo "$(horo)  positions: $n / $CIBLE   slots morts: $morts" >> $ETAT
  if [ "$n" -ge "$CIBLE" ]; then
    echo "$(horo)  cible atteinte, on laisse finir ce qui tourne et on s'arrete" >> $ETAT
    break
  fi
  for i in $(seq 0 $((SLOTS - 1))); do
    vivant bl_s${i}.pid || lancer $i
  done
  sleep 120
done

# Regrouper tout ce qui a ete recolte, puis passer l'analyse des murs dessus.
python3 - <<'PY' >> $ETAT 2>&1
import json, glob
cas=[]
sources = [f for f in sorted(glob.glob('blunder_*.json')) if f != 'blunder_tout.json'] + ['blunder.json']
for f in sources:
    try: cas += json.load(open(f))['cas']
    except Exception as e: print('illisible', f, e)
json.dump({'ref':50000,'adv':50000,'nodes':500000,'cas':cas}, open('blunder_tout.json','w'))
print('regroupe:', len(cas), 'positions ->  blunder_tout.json')
PY
SRC=blunder_tout.json node murfeat.js >> murfeat_nuit.log 2>&1
echo "=== $(horo) surveillant termine ===" >> $ETAT
