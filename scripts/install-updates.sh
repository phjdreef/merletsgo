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

data=$HOME/.zermelo-rooster
install -d -m 700 "$data"
data=$(cd "$data" && pwd -P)
case "$data" in
  *[!A-Za-z0-9_./-]*) fail "Het pad naar de opslagmap bevat niet-ondersteunde tekens." ;;
esac
uid=$(id -u)
gid=$(id -g)
base=https://raw.githubusercontent.com/phjdreef/zermelo-rooster/main
temporary=$(mktemp -d)
trap 'rm -f "$temporary/compose.yaml" "$temporary/update.sh" "$temporary/service" "$temporary/timer" "$temporary/env"; rmdir "$temporary"' EXIT

curl -fsSL "$base/compose.yaml" -o "$temporary/compose.yaml"
curl -fsSL "$base/scripts/update.sh" -o "$temporary/update.sh"
curl -fsSL "$base/deploy/meroosterlet-update.service" -o "$temporary/service"
curl -fsSL "$base/deploy/meroosterlet-update.timer" -o "$temporary/timer"
printf 'MEROOSTERLET_UID=%s\nMEROOSTERLET_GID=%s\nMEROOSTERLET_DATA_DIR=%s\n' "$uid" "$gid" "$data" > "$temporary/env"

sudo install -d -m 755 /opt/meroosterlet
sudo install -m 644 "$temporary/compose.yaml" /opt/meroosterlet/compose.yaml
sudo install -m 755 "$temporary/update.sh" /opt/meroosterlet/update.sh
sudo install -m 600 "$temporary/env" /etc/meroosterlet.env
sudo install -m 644 "$temporary/service" /etc/systemd/system/meroosterlet-update.service
sudo install -m 644 "$temporary/timer" /etc/systemd/system/meroosterlet-update.timer
sudo docker compose --project-directory /opt/meroosterlet --env-file /etc/meroosterlet.env config --quiet
sudo docker compose --project-directory /opt/meroosterlet --env-file /etc/meroosterlet.env pull

previous=false
was_running=false
if sudo docker inspect meroosterlet >/dev/null 2>&1; then
  owner=$(sudo docker inspect --format '{{.Config.User}}' meroosterlet)
  network=$(sudo docker inspect --format '{{.HostConfig.NetworkMode}}' meroosterlet)
  mount=$(sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination "/home/node/.zermelo-rooster"}}{{.Source}}{{end}}{{end}}' meroosterlet)
  mounts=$(sudo docker inspect --format '{{len .Mounts}}' meroosterlet)
  [ "$owner" = "$uid:$gid" ] && [ "$network" = host ] && [ "$mount" = "$data" ] && [ "$mounts" = 1 ] ||
    fail "De bestaande container wijkt af van de standaardinstallatie. Controleer eigenaar, netwerk en opslag voordat je doorgaat."
  if sudo docker inspect meroosterlet-before-compose >/dev/null 2>&1; then
    fail "Container meroosterlet-before-compose bestaat al; controleer eerst de vorige installatie."
  fi
  was_running=$(sudo docker inspect --format '{{.State.Running}}' meroosterlet)
  if [ "$was_running" = true ]; then sudo docker stop meroosterlet; fi
  if ! sudo docker rename meroosterlet meroosterlet-before-compose; then
    if [ "$was_running" = true ]; then sudo docker start meroosterlet; fi
    fail "De bestaande container kon niet worden voorbereid voor de migratie."
  fi
  previous=true
fi

if ! sudo docker compose --project-directory /opt/meroosterlet --env-file /etc/meroosterlet.env up -d --no-build --pull never --wait --wait-timeout 60; then
  echo "Installatie mislukt; de vorige container wordt zo mogelijk teruggezet." >&2
  if sudo docker inspect meroosterlet >/dev/null 2>&1; then sudo docker rm -f meroosterlet; fi
  if [ "$previous" = true ]; then
    sudo docker rename meroosterlet-before-compose meroosterlet
    if [ "$was_running" = true ]; then sudo docker start meroosterlet; fi
  fi
  exit 1
fi
if [ "$previous" = true ]; then sudo docker rm meroosterlet-before-compose; fi
sudo systemctl daemon-reload
sudo systemctl enable --now meroosterlet-update.timer
echo "Automatisch bijwerken is ingeschakeld voor dagelijks 03:00."
