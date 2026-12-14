#!/usr/bin/env bash
# Ne tue que les Chrome lances par nous: jamais celui de quelqu'un d'autre.
PROF=${PROF:-/tmp/contour-chrome}
for pid in $(pgrep -u "$(id -u)" chrome 2>/dev/null); do
  cl=$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null)
  case "$cl" in *"$PROF"*) kill "$pid" 2>/dev/null ;; esac
done
sleep 1
