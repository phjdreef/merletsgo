#!/bin/sh
set -eu

fail() {
  printf '%s\n' "$1" >&2
  if command -v notify-send >/dev/null 2>&1; then
    notify-send "MerLet's Go!" "$1" || true
  fi
  exit 1
}

[ -n "${WAYLAND_DISPLAY:-}" ] || fail "Schermstandby vereist een Wayland-sessie."
command -v swayidle >/dev/null 2>&1 || fail "swayidle is niet gevonden."
command -v wlopm >/dev/null 2>&1 || fail "wlopm is niet gevonden."
wlopm >/dev/null || fail "Schermstandby wordt niet ondersteund door deze desktop."

exec swayidle -C /dev/null -w timeout 900 'wlopm --off "*"' resume 'wlopm --on "*"'
