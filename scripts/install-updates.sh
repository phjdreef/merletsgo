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
new_timer_suspended=false
new_timer_enabled=false
env_installed=false
previous_env=false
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
    if [ "$env_installed" = true ]; then
      if [ "$previous_env" = true ]; then
        sudo install -m 600 "$temporary/previous-env" /etc/merletsgo.env || echo "De vorige updateconfiguratie kon niet worden teruggezet." >&2
      else
        sudo rm -f /etc/merletsgo.env || echo "De nieuwe updateconfiguratie kon niet worden verwijderd." >&2
      fi
    fi
    if [ "$new_timer_suspended" = true ]; then
      sudo systemctl start merletsgo-update.timer || echo "De updatetimer kon niet opnieuw worden gestart." >&2
    fi
  fi
  rm -f "$temporary/compose.yaml" "$temporary/update.sh" "$temporary/service" "$temporary/timer" "$temporary/env" "$temporary/previous-env"
  rmdir "$temporary"
  exit "$result"
}
trap cleanup EXIT

if sudo docker inspect merletsgo >/dev/null 2>&1; then
  previous=merletsgo
fi
project=merletsgo
if [ -n "$previous" ]; then
  owner=$(sudo docker inspect --format '{{.Config.User}}' "$previous")
  network=$(sudo docker inspect --format '{{.HostConfig.NetworkMode}}' "$previous")
  mounts=$(sudo docker inspect --format '{{len .Mounts}}' "$previous")
  mount=$(sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination "/home/node/.merletsgo"}}{{.Source}}{{end}}{{end}}' "$previous")
  expected=$data
  [ "$owner" = "$uid:$gid" ] && [ "$network" = host ] && [ "$mounts" = 1 ] &&
    [ -d "$mount" ] && [ -d "$expected" ] && [ "$(cd "$mount" && pwd -P)" = "$(cd "$expected" && pwd -P)" ] ||
    fail "De bestaande container wijkt af van de standaardinstallatie. Controleer eigenaar, netwerk en opslag."
  backup="$previous-before-merletsgo"
  if sudo docker inspect "$backup" >/dev/null 2>&1; then
    fail "Container $backup bestaat al; controleer eerst de vorige installatie."
  fi
  was_running=$(sudo docker inspect --format '{{.State.Running}}' "$previous")
  previous_project=$(sudo docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$previous")
  if [ "$previous_project" = "$project" ]; then project=merletsgo-alt; fi
fi
if sudo systemctl is-enabled --quiet merletsgo-update.timer; then
  sudo systemctl stop merletsgo-update.timer
  new_timer_suspended=true
fi
if sudo systemctl is-active --quiet merletsgo-update.service; then
  fail "Een updatecontrole is bezig. Wacht tot deze klaar is en probeer opnieuw."
fi

curl -fsSL "$base/compose.yaml" -o "$temporary/compose.yaml"
curl -fsSL "$base/scripts/update.sh" -o "$temporary/update.sh"
curl -fsSL "$base/deploy/merletsgo-update.service" -o "$temporary/service"
curl -fsSL "$base/deploy/merletsgo-update.timer" -o "$temporary/timer"
printf 'MERLETSGO_UID=%s\nMERLETSGO_GID=%s\nMERLETSGO_DATA_DIR=%s\nCOMPOSE_PROJECT_NAME=%s\n' "$uid" "$gid" "$data" "$project" > "$temporary/env"
if [ -e /etc/merletsgo.env ]; then
  sudo install -m 600 /etc/merletsgo.env "$temporary/previous-env"
  previous_env=true
fi
sudo install -d -m 755 /opt/merletsgo
sudo install -m 644 "$temporary/compose.yaml" /opt/merletsgo/compose.yaml
sudo install -m 755 "$temporary/update.sh" /opt/merletsgo/update.sh
sudo install -m 644 "$temporary/service" /etc/systemd/system/merletsgo-update.service
sudo install -m 644 "$temporary/timer" /etc/systemd/system/merletsgo-update.timer
sudo docker compose --project-name "$project" --project-directory /opt/merletsgo --env-file "$temporary/env" config --quiet
sudo docker compose --project-name "$project" --project-directory /opt/merletsgo --env-file "$temporary/env" pull

if [ -n "$previous" ]; then
  if [ "$was_running" = true ]; then
    sudo docker stop "$previous"
    stopped=true
  fi
  sudo docker rename "$previous" "$backup"
  renamed=true
fi

install -d -m 700 "$data"
new_attempt=true
sudo docker compose --project-name "$project" --project-directory /opt/merletsgo --env-file "$temporary/env" up -d --no-build --pull never --wait --wait-timeout 60 ||
  fail "Installatie mislukt; de oude container wordt zo mogelijk teruggezet."
sudo systemctl daemon-reload
env_installed=true
sudo install -m 600 "$temporary/env" /etc/merletsgo.env
new_timer_enabled=true
sudo systemctl enable --now merletsgo-update.timer
success=true
if [ "$renamed" = true ]; then sudo docker rm "$backup"; fi
echo "Automatisch bijwerken is ingeschakeld voor dagelijks 03:00."
