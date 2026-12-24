#!/bin/sh
set -eu

fail() { printf '%s\n' "$1" >&2; exit 1; }
[ "$(id -u)" -ne 0 ] || fail "Voer dit script uit als de Pi-gebruiker, niet als root."
case "$HOME" in
  *[!A-Za-z0-9_./-]*) fail "Het pad naar de gebruikersmap bevat niet-ondersteunde tekens." ;;
esac
for command in curl sudo docker systemctl; do
  command -v "$command" >/dev/null 2>&1 || fail "$command is niet gevonden."
done
sudo docker info >/dev/null
sudo docker compose version >/dev/null

home=$(cd "$HOME" && pwd -P)
data=$home/.merletsgo
legacy=$home/.zermelo-rooster
case "$data" in
  *[!A-Za-z0-9_./-]*) fail "Het pad naar de opslagmap bevat niet-ondersteunde tekens." ;;
esac
uid=$(id -u)
gid=$(id -g)
base=https://raw.githubusercontent.com/phjdreef/merletsgo/main
temporary=$(mktemp -d)
previous=
backup=
was_running=false
stopped=false
renamed=false
new_attempt=false
old_timer_suspended=false
new_timer_suspended=false
new_timer_enabled=false
success=false

cleanup() {
  result=$?
  if [ "$success" != true ]; then
    if [ "$new_timer_enabled" = true ] && [ "$new_timer_suspended" != true ]; then
      sudo systemctl disable --now merletsgo-update.timer || echo "De nieuwe updatetimer kon niet worden uitgeschakeld." >&2
    fi
    if [ "$new_attempt" = true ] && sudo docker inspect merletsgo >/dev/null 2>&1; then
      sudo docker rm -f merletsgo || echo "De mislukte nieuwe container kon niet worden verwijderd." >&2
    fi
    if [ "$renamed" = true ]; then
      if ! sudo docker rename "$backup" "$previous"; then
        echo "De oude container kon niet worden teruggezet: $backup" >&2
        stopped=false
      fi
    fi
    if [ "$stopped" = true ] && [ "$was_running" = true ]; then
      sudo docker start "$previous" || echo "De oude container kon niet worden gestart: $previous" >&2
    fi
    if [ "$old_timer_suspended" = true ]; then
      sudo systemctl start meroosterlet-update.timer || echo "De oude updatetimer kon niet opnieuw worden gestart." >&2
    fi
    if [ "$new_timer_suspended" = true ]; then
      sudo systemctl start merletsgo-update.timer || echo "De updatetimer kon niet opnieuw worden gestart." >&2
    fi
  fi
  rm -f "$temporary/compose.yaml" "$temporary/update.sh" "$temporary/service" "$temporary/timer" "$temporary/env"
  rmdir "$temporary"
  exit "$result"
}
trap cleanup EXIT

if sudo docker inspect meroosterlet >/dev/null 2>&1; then previous=meroosterlet; fi
if sudo docker inspect merletsgo >/dev/null 2>&1; then
  [ -z "$previous" ] || fail "Zowel de oude als de nieuwe container bestaat. Los dit eerst handmatig op."
  previous=merletsgo
fi
if [ -n "$previous" ]; then
  owner=$(sudo docker inspect --format '{{.Config.User}}' "$previous")
  network=$(sudo docker inspect --format '{{.HostConfig.NetworkMode}}' "$previous")
  mounts=$(sudo docker inspect --format '{{len .Mounts}}' "$previous")
  if [ "$previous" = meroosterlet ]; then
    mount=$(sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination "/home/node/.zermelo-rooster"}}{{.Source}}{{end}}{{end}}' "$previous")
    expected=$legacy
  else
    mount=$(sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination "/home/node/.merletsgo"}}{{.Source}}{{end}}{{end}}' "$previous")
    expected=$data
  fi
  [ "$owner" = "$uid:$gid" ] && [ "$network" = host ] && [ "$mounts" = 1 ] &&
    [ -d "$mount" ] && [ -d "$expected" ] && [ "$(cd "$mount" && pwd -P)" = "$(cd "$expected" && pwd -P)" ] ||
    fail "De bestaande container wijkt af van de standaardinstallatie. Controleer eigenaar, netwerk en opslag."
  backup="$previous-before-merletsgo"
  if sudo docker inspect "$backup" >/dev/null 2>&1; then
    fail "Container $backup bestaat al; controleer eerst de vorige installatie."
  fi
  was_running=$(sudo docker inspect --format '{{.State.Running}}' "$previous")
fi
if [ -L "$legacy" ]; then
  [ -d "$legacy" ] && [ -d "$data" ] && [ "$(cd "$legacy" && pwd -P)" = "$(cd "$data" && pwd -P)" ] ||
    fail "De oude opslaglink verwijst niet naar de nieuwe opslagmap."
elif [ -e "$legacy" ]; then
  [ -d "$legacy" ] || fail "De oude opslaglocatie is geen map."
  [ ! -e "$data" ] && [ ! -L "$data" ] ||
    fail "De oude en nieuwe opslagmap bestaan allebei. Voeg ze niet automatisch samen; controleer eerst de gegevens."
fi

if sudo systemctl is-enabled --quiet meroosterlet-update.timer; then
  sudo systemctl stop meroosterlet-update.timer
  old_timer_suspended=true
fi
if sudo systemctl is-enabled --quiet merletsgo-update.timer; then
  sudo systemctl stop merletsgo-update.timer
  new_timer_suspended=true
fi
if sudo systemctl is-active --quiet meroosterlet-update.service ||
   sudo systemctl is-active --quiet merletsgo-update.service; then
  fail "Een updatecontrole is bezig. Wacht tot deze klaar is en probeer opnieuw."
fi

curl -fsSL "$base/compose.yaml" -o "$temporary/compose.yaml"
curl -fsSL "$base/scripts/update.sh" -o "$temporary/update.sh"
curl -fsSL "$base/deploy/merletsgo-update.service" -o "$temporary/service"
curl -fsSL "$base/deploy/merletsgo-update.timer" -o "$temporary/timer"
printf 'MERLETSGO_UID=%s\nMERLETSGO_GID=%s\nMERLETSGO_DATA_DIR=%s\n' "$uid" "$gid" "$data" > "$temporary/env"
sudo install -d -m 755 /opt/merletsgo
sudo install -m 644 "$temporary/compose.yaml" /opt/merletsgo/compose.yaml
sudo install -m 755 "$temporary/update.sh" /opt/merletsgo/update.sh
sudo install -m 600 "$temporary/env" /etc/merletsgo.env
sudo install -m 644 "$temporary/service" /etc/systemd/system/merletsgo-update.service
sudo install -m 644 "$temporary/timer" /etc/systemd/system/merletsgo-update.timer
sudo docker compose --project-directory /opt/merletsgo --env-file /etc/merletsgo.env config --quiet
sudo docker compose --project-directory /opt/merletsgo --env-file /etc/merletsgo.env pull

if [ -n "$previous" ]; then
  if [ "$was_running" = true ]; then
    sudo docker stop "$previous"
    stopped=true
  fi
  sudo docker rename "$previous" "$backup"
  renamed=true
fi

if [ -d "$legacy" ] && [ ! -L "$legacy" ]; then
  [ ! -e "$legacy/server.lock" ] || fail "De oude opslag is nog in gebruik. Stop de app en probeer opnieuw."
  mv "$legacy" "$data"
  if ! ln -s "$data" "$legacy"; then
    mv "$data" "$legacy"
    fail "De compatibiliteitslink kon niet worden aangemaakt."
  fi
fi
install -d -m 700 "$data"
new_attempt=true
sudo docker compose --project-directory /opt/merletsgo --env-file /etc/merletsgo.env up -d --no-build --pull never --wait --wait-timeout 60 ||
  fail "Installatie mislukt; de oude container wordt zo mogelijk teruggezet."
sudo systemctl daemon-reload
new_timer_enabled=true
sudo systemctl enable --now merletsgo-update.timer
if [ "$old_timer_suspended" = true ]; then sudo systemctl disable meroosterlet-update.timer; fi
success=true
if [ "$renamed" = true ]; then sudo docker rm "$backup"; fi
echo "Automatisch bijwerken is ingeschakeld voor dagelijks 03:00."
