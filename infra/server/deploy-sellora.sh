#!/bin/bash
# Usage (only ever run by the deploy key, as root, through sudo): deploy-sellora.sh <test-<commit> | live-<commit>>
# Switches Sellora on the shared droplet to those two images (sellora-backend and sellora-frontend, the same tag), waits
# until BOTH say healthy, and goes back to the last good tag if they aren't healthy in time. Same pattern as
# /opt/setu/deploy-setu.sh and /opt/flowmerce/deploy-flowmerce.sh.
# Also the way to make a changed /opt/sellora/.env take effect: sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"
# It touches only Sellora's own containers and images: never another project's, never the front door.
# THE LOGS OUTLIVE A DEPLOY (24 Dec 2026): Docker deletes a container's log together with the container, and every deploy makes new
# containers. So right before a switch, and before going back, each container's log is packed into /opt/sellora/logs, one file a container
# (keep_logs below). Nothing about it can stop a deploy. How to read them: docs/runbook.md, "The server's logs".
set -euo pipefail

TAG="${1:-}"
[[ "$TAG" =~ ^(test|live)-[0-9a-f]{40}$ ]] || { echo "bad tag: give test-<40-character commit> or live-<40-character commit>"; exit 1; }
cd /opt/sellora
[ -f .env ] || { echo "/opt/sellora/.env is missing (setup-deploy-sellora-user.sh makes an empty one)"; exit 1; }

NEW="$TAG"
OLD="$(cat .last_good 2>/dev/null || true)"
CONTAINERS="sellora-backend sellora-frontend"
IMAGES="ghcr.io/ravikumar7357/sellora-backend ghcr.io/ravikumar7357/sellora-frontend"
WAIT_SECONDS=180
# The kept logs: this many days, this many MB in all (the oldest go first), and only while the shared disk has this many MB free.
LOG_DAYS=14
LOG_MAX_MB=300
LOG_FREE_MB=2048

both_healthy() {
  local c
  for c in $CONTAINERS; do
    [ "$(docker inspect --format '{{.State.Health.Status}}' "$c" 2>/dev/null)" = "healthy" ] || return 1
  done
}
note() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> deploy.log; echo "$*"; }
one_line() { tr -s '[:space:]' ' ' <<< "$*" | sed 's/ $//' | cut -c1-300; }

# logs/<container>-<when it was made>-<its id>.log.gz: the same container kept twice is one file. Always called with "|| true".
keep_logs() {
  local c id born f free
  [ ! -L logs ] && mkdir -p logs && chmod 700 logs || return 0
  find logs -maxdepth 1 -type f -name '*.log.gz' -mtime "+$LOG_DAYS" -delete
  free="$(df -Pm logs | awk 'NR == 2 { print $4 }')"
  if [ "${free:-0}" -lt "$LOG_FREE_MB" ]; then note "logs not kept: only ${free:-0} MB free on the disk"; return 0; fi
  for c in $CONTAINERS; do
    id="$(docker inspect --format '{{.Id}}' "$c" 2>/dev/null)" || continue
    born="$(docker inspect --format '{{.Created}}' "$c" | cut -c1-19 | tr -d ':-')"
    f="logs/$c-$born-${id:0:12}.log.gz"
    if (umask 077; set -o pipefail; timeout 60 docker logs --timestamps "$c" 2>&1 | gzip > "$f.part"); then mv -f "$f.part" "$f"
    else rm -f "$f.part"; note "logs of $c not kept"; fi
  done
  while [ "$(du -sm logs | cut -f1)" -gt "$LOG_MAX_MB" ]; do
    f="$(ls -1t logs/*.log.gz 2>/dev/null | tail -n 1)"
    [ -n "$f" ] && rm -f "$f" || break
  done
}

# The version before this one: the last tag that ran well here and holds ANOTHER commit. Not simply .last_good: when the same version is sent
# again, or test-<commit> becomes live-<commit>, .last_good is this very code. Then deploy.log knows the one before.
version_before() {
  if [ "${OLD#*-}" != "${NEW#*-}" ]; then echo "$OLD"; return 0; fi
  [ -f deploy.log ] || return 0
  awk -v code="${NEW#*-}" '$2 == "deployed" && $3 ~ /^(test|live)-[0-9a-f]+$/ && substr($3, 6) != code { tag = $3 } END { if (tag) print tag }' deploy.log
}

# THE CLEAN-UP: only this tag and the version before it stay, of Sellora's two images (a quick way back; the disk is shared). No version
# before known = nothing is removed. Always called with "|| true", once the new version runs: a clean-up that fails never fails a deploy, but
# each image that stays behind leaves its line in deploy.log.
clean_up() {
  local i t tags why
  [ -n "$BEFORE" ] || return 0
  for i in $IMAGES; do
    if ! tags="$(docker image ls --format '{{.Tag}}' "$i" 2>&1)"; then note "clean-up failed: the images of $i could not be listed: $(one_line "$tags")"; continue; fi
    for t in $tags; do
      case "$t" in "$NEW" | "$BEFORE" | "<none>") continue ;; esac
      why="$(docker image rm "$i:$t" 2>&1)" || note "clean-up failed: $i:$t is still on the disk: $(one_line "$why")"
    done
  done
}

BEFORE="$(version_before || true)"

# A pull that fails (no image, no access) stops here, before anything running is touched.
export IMAGE_TAG="$NEW"
docker compose pull
keep_logs || true
docker compose up -d --remove-orphans

waited=0
until both_healthy; do
  if [ "$waited" -ge "$WAIT_SECONDS" ]; then
    keep_logs || true   # why the new one did not come up
    if [ -n "$OLD" ]; then
      IMAGE_TAG="$OLD" docker compose up -d --remove-orphans
      note "failed: $NEW not healthy after ${WAIT_SECONDS}s, went back to $OLD"
    else
      # First deploy and it never came up: stop it, so a restarting container can't eat the droplet's memory.
      docker compose down
      note "failed: $NEW not healthy after ${WAIT_SECONDS}s, nothing to go back to, so it was stopped"
    fi
    exit 1
  fi
  sleep 5
  waited=$((waited + 5))
done

echo "$NEW" > .last_good
clean_up || true
note "deployed $NEW (before: ${BEFORE:-nothing})"
