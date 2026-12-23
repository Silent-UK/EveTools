#!/usr/bin/env bash
set -euo pipefail
umask 077
exec 9>/var/lock/evetools-deploy.lock
flock -n 9 || exit 0
repo=/opt/evetools/repo
if [[ -n "${1:-}" ]]; then
 [[ "$1" == --local && -d "$repo/.git" ]] || exit 2
else
 runuser -u evetools -- git -C "$repo" fetch origin main
fi
releases=/opt/evetools/releases
state=/var/lib/evetools-deploy
data=/var/lib/evetools
install -d -m 700 "$state"
ref=origin/main
if [[ "${1:-}" == --local ]]; then ref=HEAD; fi
sha=$(runuser -u evetools -- git -C "$repo" rev-parse "$ref")
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
if [[ -e "$state/failed-$sha" ]]; then echo "Held failed revision $sha" >&2; exit 1; fi
previous=$(readlink -e "$releases/current" || true)
release="$releases/$sha"
if [[ "$previous" == "$release" ]] && systemctl is-active --quiet evetools; then exit 0; fi
ready(){
 local expected=$1
 for attempt in {1..20}; do
  if curl -fsS --max-time 3 http://127.0.0.1:3014/health |
    /usr/bin/node -e 'const h=JSON.parse(require("node:fs").readFileSync(0,"utf8"));process.exit(h.ok&&(!process.argv[1]||h.build===process.argv[1])?0:1)' "$expected"; then return 0; fi
  sleep 1
 done
 return 1
}
switch_release(){
 ln -sfn "$1" "$releases/current.next" && mv -Tf "$releases/current.next" "$releases/current"
}
if [[ ! -d "$release" ]]; then
 stage=$(mktemp -d /var/tmp/evetools-build.XXXXXXXX)
 trap 'rm -rf -- "$stage"' EXIT
 chown evetools-build:evetools-build "$stage"
 runuser -u evetools -- git -C "$repo" archive "$sha" | runuser -u evetools-build -- tar -x -C "$stage"
 runuser -u evetools-build -- mkdir "$stage/data"
 runuser -u evetools-build -- bash -ec 'cd "$1"; export HOME="$1" npm_config_cache="$1/.npm"; npm ci --ignore-scripts --omit=dev; npm run check; npm test; rm -rf data .npm' _ "$stage"
 [[ ! -e "$stage/data" && ! -L "$stage/data" && ! -e "$stage/REVISION" && ! -L "$stage/REVISION" ]]
 runuser -u evetools-build -- ln -s "$data" "$stage/data"
 printf '%s\n' "$sha" | runuser -u evetools-build -- tee "$stage/REVISION" >/dev/null
 install -d -o root -g evetools -m 755 "$releases"
 # Move via a temporary sibling so the final directory appears atomically.
 temp=$(mktemp -d "$releases/.verified.XXXXXXXX")
 cp -a "$stage/." "$temp/"
 chown -hR root:evetools "$temp"
 chmod -R g+rX "$temp"
 mv -T "$temp" "$release"
fi
[[ -f "$release/REVISION" && $(cat "$release/REVISION") == "$sha" ]]
switch_release "$release"
if systemctl restart evetools && ready "$sha"; then
 echo "EveTools deployed: $sha"
 # Keep the five newest managed builds plus current and rollback targets.
 find "$releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\n' | sort -rn | tail -n +6 |
 while read -r stamp name; do
  path="$releases/$name"
  if [[ "$name" =~ ^[0-9a-f]{40}$ && "$path" != "$release" && "$path" != "$previous" && -f "$path/REVISION" && "$(cat "$path/REVISION")" == "$name" ]]; then
   rm -rf -- "$path"
  fi
 done
 exit 0
fi
touch "$state/failed-$sha"
if [[ -n "$previous" && -d "$previous" && "$previous" != "$release" ]]; then
 old=''
 if [[ -f "$previous/REVISION" ]]; then old=$(cat "$previous/REVISION"); fi
 if switch_release "$previous" && systemctl restart evetools && ready "$old"; then
  echo "Deployment failed. Previous release restored and healthy." >&2
  exit 1
 fi
fi
echo 'Deployment failed. No healthy rollback confirmed. Operator attention required.' >&2
exit 1
