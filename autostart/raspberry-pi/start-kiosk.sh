#!/bin/bash
# Runs Firefox in kiosk mode on the split-flap display and ends when the
# browser is gone or frozen, so that systemd starts a fresh one.
# Used by splitflap-anzeige.service; control it with the `splitflap` command.
URL="${1:-http://localhost:8001/}"
HEALTH="${URL%/}/api/health"
PROFILE="$HOME/.local/share/splitflap-firefox"   # own profile: no restore prompts, normal Firefox stays usable

mkdir -p "$PROFILE"
cat > "$PROFILE/user.js" <<'P'
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("toolkit.startup.max_resumed_crashes", -1);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("browser.translations.automaticallyPopup", false);
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
P
# No mouse pointer on top of the display (only in this profile)
mkdir -p "$PROFILE/chrome"
echo '*, *::before, *::after { cursor: none !important; }' > "$PROFILE/chrome/userContent.css"

# At boot the desktop or the server may not be ready yet
for _ in $(seq 1 60); do
    xset q >/dev/null 2>&1 && curl -fsS -m 3 -o /dev/null "$URL" && break
    sleep 1
done

# Park the mouse pointer in the bottom right corner, where the arrow points off screen
if read -r w h < <(xdotool getdisplaygeometry 2>/dev/null); then
    xdotool mousemove $((w - 1)) $((h - 1))
fi

firefox --no-remote --profile "$PROFILE" --kiosk "$URL" &
pid=$!
trap 'kill $pid 2>/dev/null; wait $pid; exit 0' TERM INT

dead=0
sleep 45 & wait $!
while kill -0 $pid 2>/dev/null; do
    xset s off -dpms 2>/dev/null   # something on the desktop switches it back on
    # Only count when the server itself answers: a server restart is no reason to restart the browser
    case "$(curl -fsS -m 5 "$HEALTH" 2>/dev/null)" in
        *'"browser_alive":true'*) dead=0 ;;
        *'"browser_alive":false'*) dead=$((dead + 1)) ;;
    esac
    if [ $dead -ge 4 ]; then
        echo "Browser meldet sich nicht mehr, Neustart"
        kill $pid; sleep 5; kill -9 $pid 2>/dev/null
        exit 1
    fi
    sleep 15 & wait $!
done
echo "Firefox wurde beendet"
exit 1
