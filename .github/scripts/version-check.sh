#!/usr/bin/env bash
# Usage: version-check.sh [version]; the version defaults to info.version of openapi/openapi.yaml.
set -euo pipefail
cd "$(dirname "$0")/../.."

want="${1:-$(sed -n 's/^  version: //p' openapi/openapi.yaml | head -1)}"
[[ -n "$want" ]] || { echo "openapi/openapi.yaml has no info.version" >&2; exit 1; }
status=0

compare() {
  [[ "$3" == "$want" ]] && return 0
  echo "$1:$2: version is $3, expected $want"
  status=1
}

# field <file> <sed pattern capturing the version>: the file must name it at least once.
field() {
  local seen=0 line found
  while IFS=: read -r line found; do
    seen=1
    compare "$1" "$line" "$found"
  done < <(sed -nE "\#$2#{=;s#$2#\1#p}" "$1" | paste -d: - -)
  [[ "$seen" == 1 ]] || compare "$1" 1 missing
}

field openapi/openapi.yaml '^  version: (.*)$'
field sdk/js/package.json '^  "version": "([^"]*)".*$'
field sdk/kotlin/gradle.properties '^yuva\.version=(.*)$'
field sdk/swift/Sources/YuvaKit/Yuva.swift '^.*static let version = "([^"]*)".*$'
field deploy/mcpb/manifest.json '^  "version": "([^"]*)".*$'
server="$(jq -r '
  def named: if type == "string" and . != "" then . else "missing" end;
  ["version", (.version | named)],
  (if (.packages | length) == 0 then ["version", "missing"], ["identifier", "missing"]
   else .packages[] | ["version", (.version | named)],
     ["identifier", ((.identifier // "") | capture("/releases/download/v(?<v>[^/]+)/").v // "missing")]
   end)
  | @tsv' server.json)"
while IFS=$'\t' read -r key found; do
  line="$(grep -nE "\"$key\"[[:space:]]*:[[:space:]]*\"[^\"]*${found//./[.]}" server.json | head -1 | cut -d: -f1 || true)"
  compare server.json "${line:-1}" "$found"
done <<< "$server"
field deploy/helm/yuva/Chart.yaml '^version: "?([^"]*)"?$'
field deploy/helm/yuva/Chart.yaml '^appVersion: "?([^"]*)"?$'

prefixes='ghcr\.io/productdevbook/yuva:|charts/yuva --version |VERSION=|productdevbook:yuva:v|productdevbook:yuva-analytics:v|exact: "'
while IFS=: read -r file line match; do
  found="$(sed -E "s#^($prefixes)##; s#[.]+\$##" <<< "$match")"
  compare "$file" "$line" "$found"
done < <(grep -rnoIE --exclude-dir=specs "($prefixes)[0-9][0-9A-Za-z.+-]*" README.md docs deploy/helm/yuva/README.md)

exit "$status"
