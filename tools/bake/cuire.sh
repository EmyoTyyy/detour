#!/usr/bin/env bash
# Cuit toute la suite, par lots, en relancant Chrome entre deux. Le pilote finit par tuer les
# dessins quand on enchaine des images lourdes; repartir d'un navigateur neuf regle la question,
# et la reprise fait qu'on ne recommence jamais ce qui est deja sorti.
set -u
BAKE="$(cd "$(dirname "$0")" && pwd)"
for tour in $(seq 1 40); do
  "$BAKE/relance.sh" >/dev/null 2>&1
  sleep 1
  "$BAKE/navigateur.sh" >/dev/null 2>&1
  node "$BAKE/film.js"
  code=$?
  echo "--- tour $tour: code $code ---"
  [ "$code" = "0" ] && exit 0
done
echo "abandon: trop de tours"
exit 1
