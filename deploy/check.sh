#!/usr/bin/env bash
# Comprueba una instalación desde el servidor: lanza scripts/check-deploy.mjs en node:26-alpine con la red del equipo.
# Uso: deploy/check.sh --tienda https://<dominio> --panel https://panel.<dominio> [--enlaces 10] [--ip <IP>] [--inseguro]
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "${BASH_SOURCE[0]}")/.."
docker run --rm --network host -v "$PWD/scripts:/s:ro" node:26-alpine node /s/check-deploy.mjs "$@"
