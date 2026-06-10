#!/bin/bash
# Start Firefox in kiosk mode (fullscreen, no browser UI) showing the
# split-flap display. Intended as a desktop autostart entry, e.g.
# ~/.config/autostart/splitflap-kiosk.desktop with
#   Exec=/path/to/splitflap/autostart/raspberry-pi/start-kiosk.sh

URL="${1:-http://localhost:8001/}"

# Keep the screen awake 24/7
xset s off -dpms 2>/dev/null || true

# Wait until the splitflap server is reachable (up to 60s) — at boot the
# desktop session may come up before the systemd service is ready
for _ in $(seq 1 60); do
    if curl -fsS -o /dev/null "$URL"; then
        break
    fi
    sleep 1
done

exec firefox --kiosk "$URL"
