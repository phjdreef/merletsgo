#!/bin/sh
set -eu

fail() {
  printf '%s\n' "$1" >&2
  if command -v notify-send >/dev/null 2>&1; then
    notify-send "MerLet's Go!" "$1" || true
  fi
  exit 1
}

if command -v chromium >/dev/null 2>&1; then
  browser=chromium
elif command -v chromium-browser >/dev/null 2>&1; then
  browser=chromium-browser
else
  fail "Chromium is niet gevonden."
fi

command -v curl >/dev/null 2>&1 || fail "curl is niet gevonden."
url=http://127.0.0.1:3210/
attempt=0
until curl --fail --silent --show-error --max-time 2 "$url" >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 60 ] || fail "MerLet's Go! is niet bereikbaar op $url."
  sleep 2
done

exec "$browser" --kiosk --noerrdialogs --disable-session-crashed-bubble --password-store=basic "$url"
