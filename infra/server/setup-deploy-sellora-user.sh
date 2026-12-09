#!/bin/bash
# Usage: sudo bash /opt/sellora/setup-deploy-sellora-user.sh        (run ONCE by an ERP teammate with sudo; safe to run again)
#
# 1. deploy-sellora (always): the login GitHub uses to put new Sellora images on the droplet. Its key can do exactly one
#    thing, run /opt/sellora/deploy-sellora.sh <test-|live-commit>. No password, no shell, no forwarding, nothing of any
#    other project. The public key must be in /opt/sellora/deploy-key.pub first (one line, ending in the label sellora-ci).
#    Ravi makes that key on his own PC; its private half goes straight into GitHub and is never sent to anyone.
# 2. sellora-ops (OPTIONAL — only if /opt/sellora/ops-keys.pub is there): the login Vansh and Vishesh use for Sellora's
#    real runs (health, mirror, parity, …). Each key can run ONLY /opt/sellora/sellora with its checked arguments: no
#    shell, no port forwarding, no other sudo. Without ops-keys.pub this part does nothing, so the ERP team can say no.
#
# It also makes the server files root-owned (the deploy logins can run them, never change them) and an empty .env (600).
# It touches nothing outside /opt/sellora except the two logins and their two sudo rules (/etc/sudoers.d/sellora-*).
set -euo pipefail

base=/opt/sellora
[ "$(id -u)" = 0 ] || { echo "run it with sudo: sudo bash $base/setup-deploy-sellora-user.sh"; exit 1; }
[ -d "$base" ] || { echo "$base is missing: sudo install -d -o ridhi -g ridhi $base"; exit 1; }
[ "$(stat -c %U "$base")" = ridhi ] || { echo "$base must be owned by ridhi: sudo chown ridhi:ridhi $base"; exit 1; }
for f in docker-compose.yml deploy-sellora.sh sellora front-door-sellora.conf install-front-door.sh; do
  [ -f "$base/$f" ] || { echo "$base/$f is missing: copy every file of infra/server/ first (README.md)"; exit 1; }
  if grep -q $'\r' "$base/$f"; then echo "$base/$f has Windows line endings: sed -i 's/\r\$//' $base/*  then run this again"; exit 1; fi
done

# The server files: owned by root. A deploy login can run the scripts but never change them (the same for the files they read).
chown root:root "$base/docker-compose.yml" "$base/deploy-sellora.sh" "$base/sellora" "$base/front-door-sellora.conf" "$base/install-front-door.sh"
chmod 755 "$base/deploy-sellora.sh" "$base/sellora" "$base/install-front-door.sh"
chmod 644 "$base/docker-compose.yml" "$base/front-door-sellora.conf"
# The settings file: root only. Its values are typed on the server, never in chat, git or GitHub.
[ -f "$base/.env" ] || install -m 600 -o root -g root /dev/null "$base/.env"
chown root:root "$base/.env"
chmod 600 "$base/.env"

# A login with no password (key only), and its sudo rule for ONE command, checked by visudo before it is used.
make_user() {
  id "$1" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$1"
  passwd -l "$1" >/dev/null
  install -d -m 700 -o "$1" -g "$1" "/home/$1/.ssh"
}
sudo_rule() {   # $1 user, $2 the one command, $3 rule file
  echo "$1 ALL=(root) NOPASSWD: $2" > "$3.new"
  chmod 440 "$3.new"
  visudo -cf "$3.new" >/dev/null
  mv "$3.new" "$3"
}
put_keys() {    # $1 user; the authorized_keys lines on standard input
  cat > "/home/$1/.ssh/authorized_keys"
  chown "$1:$1" "/home/$1/.ssh/authorized_keys"
  chmod 600 "/home/$1/.ssh/authorized_keys"
}

# ---------- 1. deploy-sellora ----------
user=deploy-sellora
if [ -f "$base/deploy-key.pub" ]; then
  pub="$(tr -d '\r' < "$base/deploy-key.pub")"
  [[ "$pub" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+\ sellora-ci$ ]] || { echo "deploy-key.pub doesn't look like the sellora-ci key (one ssh-ed25519 line ending in sellora-ci)"; exit 1; }
  make_user "$user"
  # "restrict" turns off terminals, forwarding and everything else; the key runs this one command whatever is asked.
  opts='restrict,command="sudo -n /opt/sellora/deploy-sellora.sh \"$SSH_ORIGINAL_COMMAND\""'
  printf '%s %s\n' "$opts" "$pub" | put_keys "$user"
  sudo_rule "$user" "$base/deploy-sellora.sh" /etc/sudoers.d/sellora-deploy
  rm -f "$base/deploy-key.pub"
  echo "DONE: $user can only run $base/deploy-sellora.sh <test-|live-commit>."
elif id "$user" >/dev/null 2>&1; then
  echo "$user is already set up (its key is unchanged; to replace it, put a new deploy-key.pub and run this again)."
else
  echo "$base/deploy-key.pub is missing: Ravi sends the PUBLIC half of the sellora-ci key (never the private one)"; exit 1
fi

# ---------- 2. sellora-ops (optional) ----------
user=sellora-ops
if [ -f "$base/ops-keys.pub" ]; then
  # One key per line (Vansh's, Vishesh's): ssh-ed25519 <key> <a label without spaces>. Blank lines are skipped.
  lines="$(tr -d '\r' < "$base/ops-keys.pub" | grep -v '^[[:space:]]*$' || true)"
  [ -n "$lines" ] || { echo "ops-keys.pub is empty"; exit 1; }
  while IFS= read -r k; do
    [[ "$k" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+\ [A-Za-z0-9._@-]+$ ]] || { echo "a line of ops-keys.pub is not one ssh-ed25519 key with a label: nothing was changed"; exit 1; }
  done <<< "$lines"
  make_user "$user"
  # "restrict" = no forwarding of any kind, no agent, no X11; the key runs ONLY the sellora command, with the words asked
  # passed as ONE argument that the command itself checks (no shell ever sees them). "pty" gives that one command a
  # terminal, so Ctrl-C stops a long run politely (adsjobs --until-done); it is not a shell.
  opts='restrict,pty,command="sudo -n /opt/sellora/sellora --ssh \"$SSH_ORIGINAL_COMMAND\""'
  while IFS= read -r k; do printf '%s %s\n' "$opts" "$k"; done <<< "$lines" | put_keys "$user"
  sudo_rule "$user" "$base/sellora" /etc/sudoers.d/sellora-ops
  rm -f "$base/ops-keys.pub"
  echo "DONE: $user ($(printf '%s\n' "$lines" | wc -l) key(s)) can only run $base/sellora <command>."
elif id "$user" >/dev/null 2>&1; then
  echo "$user is already set up (its keys are unchanged; to replace them, put a new ops-keys.pub and run this again)."
else
  echo "$user: not set up (no $base/ops-keys.pub). That is fine: it is optional."
fi

sshd -T 2>/dev/null | grep -iE '^(allowusers|allowgroups|denyusers) ' \
  && echo "ssh has a user allow-list (above): add deploy-sellora (and sellora-ops, if made) to it, as was done for deploy-setu." \
  || echo "ssh: no user allow-list, the new logins can log in."
