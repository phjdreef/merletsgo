#!/bin/sh
set -eu

fail() { printf '%s\n' "$1" >&2; exit 1; }
[ "$(id -u)" -ne 0 ] || fail "Voer dit script uit als de Pi-gebruiker, niet als root."
case "$HOME" in
  *[!A-Za-z0-9_./-]*) fail "Het pad naar de gebruikersmap bevat niet-ondersteunde tekens." ;;
esac
user=$(id -un)
case "$user" in
  ''|*[!A-Za-z0-9_-]*) fail "De gebruikersnaam bevat niet-ondersteunde tekens." ;;
esac
for command in sudo apt-get dpkg dpkg-query systemctl awk; do
  command -v "$command" >/dev/null 2>&1 || fail "$command is niet gevonden."
done
[ "$(dpkg --print-architecture)" = arm64 ] || fail "Gebruik Raspberry Pi OS 64-bit (arm64)."
codename=$(awk -F= '/^VERSION_CODENAME=/{gsub(/"/, "", $2); print $2; exit}' /etc/os-release)
case "$codename" in
  bookworm|trixie) ;;
  *) fail "Gebruik Raspberry Pi OS 64-bit met desktop op basis van Bookworm of Trixie." ;;
esac
command -v lightdm >/dev/null 2>&1 || fail "Installeer Raspberry Pi OS met desktop en LightDM; de Lite-versie wordt niet ondersteund."
[ "$(systemctl show --property=Id --value display-manager.service)" = lightdm.service ] ||
  fail "De ingestelde displaymanager is niet LightDM."

temporary=$(mktemp -d)
trap 'rm -f "$temporary/docker.asc" "$temporary/docker.sources" "$temporary/kiosk.sh" "$temporary/screen-idle.sh" "$temporary/install-updates.sh" "$temporary/lightdm.conf" "$temporary/lightdm-output"; rmdir "$temporary"' EXIT

echo "Chromium en de benodigde hulpmiddelen installeren..."
sudo apt-get update
sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl chromium
if [ "$codename" = trixie ]; then
  sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y swayidle wlopm
fi
command -v chromium >/dev/null 2>&1 || command -v chromium-browser >/dev/null 2>&1 ||
  fail "Chromium is na installatie niet gevonden."

if command -v docker >/dev/null 2>&1; then
  sudo docker compose version >/dev/null || fail "Docker is al geïnstalleerd, maar Docker Compose ontbreekt. Installeer de Compose-plugin en probeer opnieuw."
else
  for package in docker.io docker-compose docker-doc docker-buildx podman-docker containerd runc; do
    status=$(dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null || true)
    [ "$status" != installed ] || fail "Pakket $package is al geïnstalleerd en kan conflicteren met Docker Engine. Los dit eerst handmatig op."
  done
  [ ! -e /etc/apt/sources.list.d/docker.sources ] && [ ! -e /etc/apt/sources.list.d/docker.list ] &&
    [ ! -e /etc/apt/keyrings/docker.asc ] ||
    fail "Er bestaat al een Docker-pakketbron of sleutel. Controleer de bestaande Docker-installatie."
  echo "Docker Engine en Docker Compose installeren..."
  curl -fsSL https://download.docker.com/linux/debian/gpg -o "$temporary/docker.asc"
  printf 'Types: deb\nURIs: https://download.docker.com/linux/debian\nSuites: %s\nComponents: stable\nArchitectures: arm64\nSigned-By: /etc/apt/keyrings/docker.asc\n' "$codename" > "$temporary/docker.sources"
  sudo install -d -m 755 /etc/apt/keyrings
  sudo install -m 644 "$temporary/docker.asc" /etc/apt/keyrings/docker.asc
  sudo install -m 644 "$temporary/docker.sources" /etc/apt/sources.list.d/docker.sources
  sudo apt-get update
  sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

sudo systemctl enable --now docker
sudo docker info >/dev/null
sudo docker compose version >/dev/null

base=https://raw.githubusercontent.com/phjdreef/merletsgo/main
curl -fsSL "$base/scripts/kiosk.sh" -o "$temporary/kiosk.sh"
if [ "$codename" = trixie ]; then
  curl -fsSL "$base/scripts/screen-idle.sh" -o "$temporary/screen-idle.sh"
  sh -n "$temporary/screen-idle.sh"
fi
curl -fsSL "$base/scripts/install-updates.sh" -o "$temporary/install-updates.sh"
sh -n "$temporary/kiosk.sh"
sh -n "$temporary/install-updates.sh"
sh "$temporary/install-updates.sh"

install -d -m 755 "$HOME/.local/bin" "$HOME/.config/autostart"
install -m 700 "$temporary/kiosk.sh" "$HOME/.local/bin/merletsgo-kiosk"
printf '[Desktop Entry]\nType=Application\nName=MerLet'\''s Go!\nExec="%s/.local/bin/merletsgo-kiosk"\n' "$HOME" > "$HOME/.config/autostart/merletsgo.desktop"
if [ "$codename" = trixie ]; then
  install -m 700 "$temporary/screen-idle.sh" "$HOME/.local/bin/merletsgo-screen-idle"
  printf '[Desktop Entry]\nType=Application\nName=MerLet'\''s Go! schermstandby\nExec="%s/.local/bin/merletsgo-screen-idle"\n' "$HOME" > "$HOME/.config/autostart/merletsgo-screen-idle.desktop"
fi
printf '[Seat:*]\nautologin-user=%s\nautologin-user-timeout=0\n' "$user" > "$temporary/lightdm.conf"
sudo install -d -m 755 /etc/lightdm/lightdm.conf.d
sudo install -m 644 "$temporary/lightdm.conf" /etc/lightdm/lightdm.conf.d/99-merletsgo.conf
if ! sudo lightdm --show-config > "$temporary/lightdm-output" 2>&1; then
  cat "$temporary/lightdm-output" >&2
  fail "De LightDM-configuratie kon niet worden gecontroleerd."
fi
awk -v expected="$user" '
  /\[[^]]+\]$/ {
    seat = ($0 ~ /\[Seat:[^]]+\]$/)
    wildcard = ($0 ~ /\[Seat:\*\]$/)
    next
  }
  seat {
    sub(/^[[:alnum:]]+[[:space:]]+/, "")
    if ($0 ~ /^autologin-user=/) {
      if ($0 != "autologin-user=" expected) conflict = 1
      else if (wildcard) found = 1
    }
    if ($0 ~ /^autologin-user-timeout=/ && $0 != "autologin-user-timeout=0") conflict = 1
  }
  END { exit !(found && !conflict) }
' "$temporary/lightdm-output" ||
  fail "Een andere LightDM-instelling overschrijft automatisch aanmelden. Controleer /etc/lightdm/lightdm.conf."
sudo systemctl enable lightdm
sudo systemctl set-default graphical.target
systemctl is-enabled --quiet merletsgo-update.timer || fail "De automatische updatecontrole is niet ingeschakeld."
curl --fail --silent --show-error --retry 10 --retry-delay 1 --retry-connrefused http://127.0.0.1:3210/ >/dev/null
echo "MerLet's Go! is geïnstalleerd. Herstart de Pi met: sudo reboot"
