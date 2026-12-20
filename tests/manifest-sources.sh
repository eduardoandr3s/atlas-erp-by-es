#!/usr/bin/env bash
# Ejecutar desde la raíz con bash tests/manifest-sources.sh
set -euo pipefail
rule=.github/scripts/check-manifest-sources.jq
count=0
check() {
  local status=0
  jq -n -f "$rule" <<< "$2" 2>/dev/null || status=$?
  if [[ $status != "$1" ]]; then
    printf 'Expected %s, got %s for %s\n' "$1" "$status" "$2" >&2
    exit 1
  fi
  count=$((count + 1))
}

check 0 "$(cat package.json)"
check 0 '{"overrides":{"@org/pkg@^1":{".":"$ref","child":"$@org/ref"}}}'
for spec in '^1' '>=1 <2' '*' latest 1.0.0; do
  check 0 "$(jq -nc --arg s "$spec" '{dependencies:{pkg:$s}}')"
done
for section in dependencies devDependencies optionalDependencies peerDependencies overrides; do
  for value in null false 42 '[]'; do
    check 1 "{\"$section\":$value}"
    check 1 "{\"$section\":{\"pkg\":$value}}"
  done
  for spec in npm:pkg file:pkg github:u/r u/r git+https://example.invalid http://example.invalid https://example.invalid evil.tgz ' evil.TAR.GZ ' evil.tar . .local $'latest\n'; do
    check 1 "$(jq -nc --arg k "$section" --arg s "$spec" '{($k):{pkg:$s}}')"
  done
done
check 1 ''
check 1 '{} {}'
check 1 '[]'
check 1 '{"dependencies":{"pkg":"$ref"}}'
check 1 '{"overrides":{"parent":{"child":{"dep":"https://example.invalid"}}}}'
check 1 '{"overrides":{"parent@file:local":{"child":"1"}}}'
check 1 '{"overrides":{"parent":{".":{}}}}'

# Un selector rechazado puede incluir una URL. Mostrar solo la ruta del padre.
selector='{"overrides":{"parent":{"pkg@https://example.invalid/fake.tgz":{"dep":"1"}}}}'
check 1 "$selector"
diagnostic=$(jq -n -f "$rule" <<< "$selector" 2>&1 || true)
[[ $diagnostic == *'["overrides","parent"]'* && $diagnostic != *'example.invalid'* ]]
printf '%d checks passed\n' "$count"
