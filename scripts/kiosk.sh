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

data_dir="$HOME/.merletsgo"
umask 077
mkdir -p "$data_dir"
rm -f "$data_dir/kiosk.ready" "$data_dir/kiosk.request" "$data_dir/kiosk.ack"
"$browser" --kiosk --noerrdialogs --disable-session-crashed-bubble --password-store=basic \
  --user-data-dir="$HOME/.cache/merletsgo-kiosk" "$url" &
browser_pid=$!
cleanup() {
  rm -f "$data_dir/kiosk.ready" "$data_dir/kiosk.request"
}
stop() {
  kill "$browser_pid" 2>/dev/null || true
  wait "$browser_pid" 2>/dev/null || true
  cleanup
  exit 0
}
trap stop HUP INT TERM
trap cleanup EXIT

while kill -0 "$browser_pid" 2>/dev/null; do
  : > "$data_dir/kiosk.ready"
  if [ -f "$data_dir/kiosk.request" ]; then
    request=$(cat "$data_dir/kiosk.request")
    case "$request" in
      *[!0-9a-f-]*|'') ;;
      *)
        if [ "${#request}" -eq 36 ]; then
          rm -f "$data_dir/kiosk.request" "$data_dir/kiosk.ready"
          if kill "$browser_pid" 2>/dev/null; then
            wait "$browser_pid" 2>/dev/null || true
            printf '%s\n' "$request" > "$data_dir/kiosk.ack"
            exit 0
          fi
        fi
        ;;
    esac
  fi
  sleep 1
done
wait "$browser_pid"
