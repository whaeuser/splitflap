#!/bin/bash
# Sets up the kiosk display for the current user (run on the Pi).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p ~/.config/systemd/user ~/.config/autostart
install -m 644 splitflap-anzeige.service ~/.config/systemd/user/
install -m 644 splitflap-kiosk.desktop ~/.config/autostart/
sudo -n ln -sfn "$PWD/anzeige" /usr/local/bin/anzeige
systemctl --user daemon-reload
echo "Eingerichtet. Starten mit: anzeige neu"
