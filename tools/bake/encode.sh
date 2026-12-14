#!/usr/bin/env bash
# Recolle les images en un film qui boucle. Ce shader ne se repete pas tout seul: on rend
# RECOUVR images APRES la fin de la boucle et on les fond par-dessus le debut. L'image 0 du film
# est alors la suite exacte de la derniere, et la couture ne se voit pas.
set -eu
OUT=${OUT:-$(dirname "$0")/out}
N=${N:-192}; FPS=${FPS:-24}; RECOUVR=${RECOUVR:-24}; CRF=${CRF:-20}
DEST=${DEST:-$(dirname "$0")/trou.mp4}
DUREE=$(python3 -c "print($RECOUVR/$FPS)")
ffmpeg -y -loglevel error \
  -framerate "$FPS" -start_number 0 -i "$OUT/f%05d.png" \
  -framerate "$FPS" -start_number "$N" -i "$OUT/f%05d.png" \
  -filter_complex "[1:v]format=rgba,fade=t=out:st=0:d=$DUREE:alpha=1[queue];[0:v][queue]overlay=format=auto,format=yuv420p" \
  -frames:v "$N" -c:v libx264 -preset slow -crf "$CRF" -g "$FPS" -movflags +faststart -an "$DEST"
ls -lh "$DEST" | awk '{print $9, $5}'
