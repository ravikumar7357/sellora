#!/bin/bash
# Usage (only ever run by the deploy key, as root, through sudo): deploy-sellora.sh <test-<commit> | live-<commit>>
# Switches Sellora on the shared droplet to those two images (sellora-backend and sellora-frontend, the same tag), waits
# until BOTH say healthy, and goes back to the last good tag if they aren't healthy in time. Same pattern as
# /opt/setu/deploy-setu.sh and /opt/flowmerce/deploy-flowmerce.sh.
# Also the way to make a changed /opt/sellora/.env take effect: sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"
# It touches only Sellora's own containers and images: never another project's, never the front door.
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

both_healthy() {
  local c
  for c in $CONTAINERS; do
    [ "$(docker inspect --format '{{.State.Health.Status}}' "$c" 2>/dev/null)" = "healthy" ] || return 1
  done
}
note() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> deploy.log; echo "$*"; }

# A pull that fails (no image, no access) stops here, before anything running is touched.
export IMAGE_TAG="$NEW"
docker compose pull
docker compose up -d --remove-orphans

waited=0
until both_healthy; do
  if [ "$waited" -ge "$WAIT_SECONDS" ]; then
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
# Keep only this tag and the one before it of Sellora's two images (a quick way back; the disk is shared).
for I in $IMAGES; do
  docker image ls --format '{{.Repository}}:{{.Tag}}' "$I" \
    | grep -vxF -e "$I:$NEW" -e "$I:${OLD:-none}" \
    | xargs -r docker image rm >/dev/null 2>&1 || true
done
note "deployed $NEW (before: ${OLD:-nothing})"
