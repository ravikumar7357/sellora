#!/usr/bin/env bash
# One place for the SSH part of BOTH deploy workflows (deploy-test.yml and deploy-live.yml).
#   bash .github/scripts/sellora-ssh.sh          only checks the three deploy secrets (seconds; pushes nothing)
#   bash .github/scripts/sellora-ssh.sh <tag>    checks them, then runs deploy-sellora.sh <tag> on the droplet
# Reads KEY, HOSTS and HOST from the environment
# (SELLORA_DEPLOY_SSH_KEY, SELLORA_DEPLOY_KNOWN_HOSTS, SELLORA_DEPLOY_HOST).
set -euo pipefail

fail() { echo "::error::$*"; exit 1; }

[ -n "${KEY:-}" ] && [ -n "${HOSTS:-}" ] && [ -n "${HOST:-}" ] \
  || fail "SELLORA_DEPLOY_SSH_KEY, SELLORA_DEPLOY_KNOWN_HOSTS and SELLORA_DEPLOY_HOST must all be set in this environment."

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT   # the private key is deleted even when ssh fails
key="$work/key"
known="$work/known_hosts"

# Undo what Windows and copy-paste do to text: a UTF-8 BOM, CRLF line ends, literal "\n",
# indentation, trailing spaces and blank lines.
tidy() {
  sed -e '1s/^\xEF\xBB\xBF//' -e 's/\\n/\n/g' | tr -d '\r' \
    | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e '/^$/d'
}

# 1. The private key. Best stored as ONE base64 line (nothing can mangle that); a pasted key works too.
if grep -q -- '-----BEGIN' <<<"$KEY"; then
  printf '%s\n' "$KEY" | tidy > "$key"
else
  tr -d ' \t\r\n' <<<"$KEY" | base64 -d 2>/dev/null | tidy > "$key" \
    || fail "SELLORA_DEPLOY_SSH_KEY is neither a private key nor base64 of one."
fi

# A key whose line breaks turned into spaces (pasted through a one-line box): rebuild its lines.
if [ "$(wc -l < "$key")" -le 1 ]; then
  head="$(grep -o -- '-----BEGIN [A-Z ]*-----' "$key" || true)"
  if [ -n "$head" ]; then
    foot="${head/BEGIN/END}"
    body="$(sed -e "s/$head//" -e "s/$foot//" "$key" | tr -d ' ')"
    { echo "$head"; fold -w 64 <<<"$body"; echo "$foot"; } > "$key"
  fi
fi
chmod 600 "$key"

if ! ssh-keygen -y -P '' -f "$key" > "$work/key.pub" 2> "$work/why"; then
  fail "SELLORA_DEPLOY_SSH_KEY is not a usable private key ($(tr '\n' ' ' < "$work/why")). Usual causes: it has a passphrase, it is the .pub half, or it is a PuTTY .ppk file. Re-save it as described in docs/runbook.md."
fi
echo "Deploy key fingerprint: $(ssh-keygen -lf "$work/key.pub")"
echo "  (it must match the key in deploy-sellora's ~/.ssh/authorized_keys on the droplet)"

# 2. The droplet's host key line, so the connection cannot be redirected.
printf '%s\n' "$HOSTS" | tidy > "$known"
ssh-keygen -F "$HOST" -f "$known" > /dev/null \
  || fail "SELLORA_DEPLOY_KNOWN_HOSTS has no line for the address in SELLORA_DEPLOY_HOST. Make it with: ssh-keyscan -t ed25519 <that exact address>"

if [ $# -eq 0 ]; then
  echo "Deploy secrets are readable."
  exit 0
fi

# 3. Deploy. The droplet's forced command runs deploy-sellora.sh with this tag; it checks /health and rolls back.
set +e
ssh -i "$key" \
  -o IdentitiesOnly=yes -o BatchMode=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$known" \
  -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 \
  deploy-sellora@"$HOST" "$1"
rc=$?
set -e
if [ "$rc" -eq 255 ]; then
  fail "SSH itself failed, not the deploy script. The secrets passed the checks above, so the droplet does not accept this key: compare the fingerprint above with 'ssh-keygen -lf ~deploy-sellora/.ssh/authorized_keys' on the droplet."
fi
exit "$rc"
