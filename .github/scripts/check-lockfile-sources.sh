#!/usr/bin/env bash
# Comprueba los orígenes declarados en el manifiesto y en el bloqueo antes de npm.
# Uso, desde la raíz del repositorio y antes de cualquier otro comando npm:
#   bash .github/scripts/check-lockfile-sources.sh
set -euo pipefail

# npm-shrinkwrap.json sustituiría al bloqueo, npm completa con yarn.lock el origen de las entradas que no
# tienen `resolved` y un .npmrc del proyecto podría cambiar el registro, el proxy o la caché que usa npm.
# Ninguno de los tres se admite.
for file in npm-shrinkwrap.json yarn.lock .npmrc; do
  if [[ -e "${file}" || -L "${file}" ]]; then
    echo "::error file=${file}::${file} no está permitido porque cambiaría lo que instala npm ci."
    exit 1
  fi
done

if ! jq -n -f .github/scripts/check-lockfile-sources.jq package-lock.json; then
  echo "::error file=package-lock.json::No se pudo vincular el bloqueo con versiones del registro público de npm. La causa aparece justo encima."
  exit 1
fi

if ! jq -n -f .github/scripts/check-manifest-sources.jq package.json; then
  echo "::error file=package.json::Revisa las dependencias y overrides del manifiesto. Solo se admite el registro público de npm."
  exit 1
fi
