#!/bin/sh
set -eu

fail() {
  printf '%s\n' "$1" >&2
  if command -v notify-send >/dev/null 2>&1; then
    notify-send "MerLet's Go!" "$1" || true
  fi
  exit 1
}

case "${1:-}" in
  idle|long-idle|resume|update)
    [ -n "${MERLETSGO_SCREEN_RUNTIME:-}" ] || fail "Schermstatus ontbreekt."
    exec flock -x "$MERLETSGO_SCREEN_RUNTIME/lock" sh "$MERLETSGO_SCREEN_SCRIPT" locked "$@"
    ;;
  locked)
    runtime=$MERLETSGO_SCREEN_RUNTIME
    case "$2" in
      idle) : > "$runtime/idle" ;;
      long-idle) : > "$runtime/long-idle" ;;
      resume)
        rm -f "$runtime/idle" "$runtime/long-idle"
        if [ -f "$runtime/off" ]; then
          wlopm --on '*' || fail "Het scherm kon niet worden gewekt."
          rm -f "$runtime/off"
        fi
        ;;
      update)
        mode=$3
        should_off=false
        if {
          { [ "$mode" = outside ] && [ -f "$runtime/idle" ]; } ||
          { [ "$mode" = legacy ] && [ -f "$runtime/long-idle" ]; }
        }; then
          should_off=true
        fi
        if [ -f "$runtime/off" ] && [ "$should_off" = false ]; then
          wlopm --on '*' || fail "Het scherm kon niet worden gewekt."
          rm -f "$runtime/off"
        elif [ ! -f "$runtime/off" ] && [ "$should_off" = true ]; then
          wlopm --off '*' || fail "Het scherm kon niet in standby worden gezet."
          : > "$runtime/off"
        fi
        ;;
      *) fail "Onbekende schermactie." ;;
    esac
    exit 0
    ;;
esac

[ -n "${WAYLAND_DISPLAY:-}" ] || fail "Schermstandby vereist een Wayland-sessie."
command -v swayidle >/dev/null 2>&1 || fail "swayidle is niet gevonden."
command -v wlopm >/dev/null 2>&1 || fail "wlopm is niet gevonden."
command -v flock >/dev/null 2>&1 || fail "flock is niet gevonden."
command -v curl >/dev/null 2>&1 || fail "curl is niet gevonden."
wlopm >/dev/null || fail "Schermstandby wordt niet ondersteund door deze desktop."

case "$0" in
  /*) MERLETSGO_SCREEN_SCRIPT=$0 ;;
  *) MERLETSGO_SCREEN_SCRIPT="$(pwd)/$0" ;;
esac
MERLETSGO_SCREEN_RUNTIME=$(mktemp -d "${XDG_RUNTIME_DIR:-/tmp}/merletsgo-screen.XXXXXXXX")
export MERLETSGO_SCREEN_SCRIPT MERLETSGO_SCREEN_RUNTIME
runtime=$MERLETSGO_SCREEN_RUNTIME
ready="$HOME/.merletsgo/screen.ready"
mkdir -p "$HOME/.merletsgo"
swayidle -C /dev/null -w \
  timeout 60 'sh "$MERLETSGO_SCREEN_SCRIPT" idle' resume 'sh "$MERLETSGO_SCREEN_SCRIPT" resume' \
  timeout 900 'sh "$MERLETSGO_SCREEN_SCRIPT" long-idle' resume 'sh "$MERLETSGO_SCREEN_SCRIPT" resume' &
swayidle_pid=$!
cleanup() {
  kill "$swayidle_pid" 2>/dev/null || true
  wait "$swayidle_pid" 2>/dev/null || true
  if [ -f "$runtime/off" ]; then
    wlopm --on '*' || echo "Het scherm kon niet worden gewekt bij afsluiten." >&2
  fi
  rm -f "$ready" "$runtime/lock" "$runtime/idle" "$runtime/long-idle" "$runtime/off"
  rmdir "$runtime"
}
trap cleanup EXIT
trap 'exit 0' HUP INT TERM

unavailable=false
while kill -0 "$swayidle_pid" 2>/dev/null; do
  if mode=$(curl --fail --silent --max-time 2 http://127.0.0.1:3210/screen-mode); then
    case "$mode" in
      school|outside|legacy)
        sh "$MERLETSGO_SCREEN_SCRIPT" update "$mode"
        : > "$ready"
        unavailable=false
        ;;
      *) fail "De app gaf een ongeldige schermstatus." ;;
    esac
  else
    rm -f "$ready"
    if [ "$unavailable" = false ]; then
      echo "Schermtijden zijn tijdelijk niet beschikbaar; standby na 15 minuten wordt gebruikt." >&2
      unavailable=true
    fi
    sh "$MERLETSGO_SCREEN_SCRIPT" update legacy
  fi
  sleep 5
done
wait "$swayidle_pid" || fail "Schermstandby is onverwacht gestopt."
fail "Schermstandby is onverwacht gestopt."
