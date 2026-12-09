#!/bin/bash
# Usage: sudo bash /opt/sellora/install-front-door.sh            put Sellora on the front door (its own subdomain)
#        sudo bash /opt/sellora/install-front-door.sh --remove   take Sellora off the front door again
#
# Copies /opt/sellora/front-door-sellora.conf to /opt/edge/conf.d/sellora.conf — Sellora's OWN file, never rone.conf or any
# other project's — then runs "nginx -t" in edge-nginx. If nginx refuses, the file is taken away again (or the previous
# Sellora file is put back) BEFORE anything reloads, so every project on the droplet keeps running exactly as before.
# It reloads only when the test passed. A previous sellora.conf is kept in /opt/sellora (never in /opt/edge).
# Run it only after both Sellora containers are up and healthy, or Sellora gives a 502 until then.
set -euo pipefail

src=/opt/sellora/front-door-sellora.conf
dir=/opt/edge/conf.d
live=$dir/sellora.conf
stamp="$(date +%Y%m%d-%H%M%S)"

[ "$(id -u)" = 0 ] || { echo "run it with sudo"; exit 1; }
[ -d "$dir" ] || { echo "$dir is missing (is this the shared droplet?)"; exit 1; }
docker ps --format '{{.Names}}' | grep -qx edge-nginx || { echo "the front door (edge-nginx) is not running; nothing was changed"; exit 1; }

bak=""   # the previous Sellora file, kept in /opt/sellora (empty = there was none)
put_back() { if [ -n "$bak" ]; then cp -p "$bak" "$live"; else rm -f "$live"; fi; }
test_and_reload() {
  if docker exec edge-nginx nginx -t; then
    docker exec edge-nginx nginx -s reload
    return 0
  fi
  put_back
  echo "nginx refused it; Sellora's file was put back as it was and nothing was reloaded."
  exit 1
}

if [ "${1:-}" = --remove ]; then
  [ -f "$live" ] || { echo "$live is not there; nothing to do"; exit 0; }
  bak="/opt/sellora/sellora.conf.$stamp.bak"
  cp -p "$live" "$bak"
  rm -f "$live"
  test_and_reload
  echo "Sellora is off the front door (the file is kept as $bak)."
  exit 0
fi

[ -s "$src" ] || { echo "$src is missing"; exit 1; }
if grep -q $'\r' "$src"; then echo "$src has Windows line endings: sed -i 's/\r\$//' $src"; exit 1; fi
if grep -q 'CHANGE-ME' "$src"; then echo "the subdomain in $src is still the placeholder: the real name is set in git first (README.md)"; exit 1; fi
name="$(awk '$1 == "server_name" { sub(/;$/, "", $2); print $2; exit }' "$src")"
[[ "$name" =~ ^[a-z0-9.-]+$ ]] || { echo "could not read the subdomain from $src"; exit 1; }
cert=/opt/edge/letsencrypt/live/$name
[ -s "$cert/fullchain.pem" ] && [ -s "$cert/privkey.pem" ] || { echo "the certificate for $name is missing in $cert: the ERP side issues it first (README.md)"; exit 1; }
for c in sellora-backend sellora-frontend; do
  docker ps --format '{{.Names}}' | grep -qx "$c" || { echo "the $c container is not running: deploy first"; exit 1; }
done
# Another project's file must not already answer this name (reading only).
other="$(grep -lF "$name" "$dir"/*.conf 2>/dev/null | grep -vxF "$live" || true)"
[ -z "$other" ] || { echo "$name is already in $other: nothing was changed"; exit 1; }

if [ -f "$live" ]; then
  bak="/opt/sellora/sellora.conf.$stamp.bak"
  cp -p "$live" "$bak"
  echo "kept the previous Sellora file as $bak"
fi
# "sellora.conf.new" does not end in .conf, so nginx never reads it half-written.
install -m 644 -o root -g root "$src" "$live.new"
mv "$live.new" "$live"
test_and_reload
echo "live: https://$name/ (the page) and https://$name/backend/health (the backend)"
