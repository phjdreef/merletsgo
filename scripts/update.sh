#!/bin/sh
set -eu

image=${MERLETSGO_IMAGE:-ghcr.io/phjdreef/merletsgo:latest}
running=$(docker inspect --format '{{.State.Running}}' merletsgo)
if [ "$running" != true ]; then
  echo "MerLet's Go! is gestopt; de update wordt overgeslagen."
  exit 0
fi

previous=$(docker inspect --format '{{.Image}}' merletsgo)
docker compose pull
latest=$(docker image inspect --format '{{.Id}}' "$image")
if [ "$previous" = "$latest" ]; then
  echo "MerLet's Go! is al bijgewerkt."
  exit 0
fi

if docker compose up -d --no-build --pull never --wait --wait-timeout 60; then
  echo "MerLet's Go! is bijgewerkt."
else
  echo "De update is mislukt; de vorige image wordt teruggezet." >&2
  if ! MERLETSGO_IMAGE="$previous" docker compose up -d --no-build --pull never --wait --wait-timeout 60; then
    echo "Terugzetten is mislukt. Controleer docker compose en de containerlogs." >&2
  fi
  exit 1
fi
