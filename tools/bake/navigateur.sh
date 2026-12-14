#!/usr/bin/env bash
# Chrome sans tete sur la VRAIE carte graphique, et un petit serveur qui sert le depot tel quel.
# Les deux sont volontairement ici et pas dans un dossier temporaire: celui-ci se fait effacer.
PROF=${PROF:-/tmp/contour-chrome}
REPO=/home/emyot/detour
curl -s --max-time 2 http://127.0.0.1:8731/ >/dev/null 2>&1 || (cd "$REPO" && nohup python3 -m http.server 8731 >/dev/null 2>&1 & sleep 1)
if ! curl -s --max-time 2 http://127.0.0.1:9230/json/version >/dev/null 2>&1; then
  rm -rf "$PROF"; mkdir -p "$PROF"
  nohup google-chrome --headless=new --remote-debugging-port=9230 --user-data-dir="$PROF" \
    --no-first-run --no-default-browser-check --mute-audio \
    --use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist --enable-gpu-rasterization \
    --disable-accelerated-video-decode --autoplay-policy=no-user-gesture-required \
    --window-size=1280,900 about:blank >/dev/null 2>&1 &
  for i in $(seq 1 40); do curl -s --max-time 2 http://127.0.0.1:9230/json/version >/dev/null 2>&1 && break; sleep 1; done
fi
