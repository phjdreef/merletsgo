#!/bin/sh
set -eu

image=${MEROOSTERLET_IMAGE:-ghcr.io/phjdreef/meroosterlet:latest}
running=$(docker inspect --format '{{.State.Running}}' meroosterlet)
if [ "$running" != true ]; then
  echo "MeRoosterLet is gestopt; de update wordt overgeslagen."
  exit 0
fi

previous=$(docker inspect --format '{{.Image}}' meroosterlet)
docker compose pull
latest=$(docker image inspect --format '{{.Id}}' "$image")
if [ "$previous" = "$latest" ]; then
  echo "MeRoosterLet is al bijgewerkt."
  exit 0
fi

if docker compose up -d --no-build --pull never --wait --wait-timeout 60; then
  echo "MeRoosterLet is bijgewerkt."
else
  echo "De update is mislukt; de vorige image wordt teruggezet." >&2
  if ! MEROOSTERLET_IMAGE="$previous" docker compose up -d --no-build --pull never --wait --wait-timeout 60; then
    echo "Terugzetten is mislukt. Controleer docker compose en de containerlogs." >&2
  fi
  exit 1
fi
