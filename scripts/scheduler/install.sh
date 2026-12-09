#!/usr/bin/env bash
# Installs the systemd user timers that dispatch this repo's scheduled
# workflows. Run it as the user whose `gh` is signed in. Run it again after
# changing a unit here.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dest="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
mkdir -p "$dest"
cp "$here"/aurral-*.service "$here"/aurral-*.timer "$dest"/
systemctl --user daemon-reload
for t in "$here"/aurral-*.timer; do
  systemctl --user enable --now "$(basename "$t")"
done
if [ "$(loginctl show-user "$USER" -p Linger --value)" != yes ]; then
  echo "Timers stop when you log out. To keep them running, run:"
  echo "  sudo loginctl enable-linger $USER"
fi
systemctl --user list-timers 'aurral-*'
