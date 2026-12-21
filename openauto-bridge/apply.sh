#!/bin/bash
#
# Put FRANK's navigation bridge into an OpenAuto source tree.
#
# Nothing inside OpenAuto's own logic is touched. This adds one source
# file to autoapp and two lines to its main: the bridge implements
# IAndroidAutoInterface, which openDsh built as an extension point for
# exactly this.
#
# Idempotent - run it again after `git pull` in the openauto tree and
# it will reapply cleanly, or tell you it is already applied.
#
#   ./apply.sh [/opt/openauto/openauto]
#
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TREE="${1:-/opt/openauto/openauto}"

say()  { echo -e "${CYAN}$*${NC}"; }
ok()   { echo -e "${GREEN}  ok${NC}  $*"; }
warn() { echo -e "${YELLOW}  --${NC}  $*"; }
die()  { echo -e "${RED}error:${NC} $*" >&2; exit 1; }

[ -d "$TREE" ] || die "no such directory: $TREE
       pass the openauto source tree as the first argument."

MAIN="$TREE/autoapp/autoapp.cpp"
CMAKE="$TREE/autoapp/CMakeLists.txt"

[ -f "$MAIN" ]  || die "not an openauto tree: $MAIN missing"
[ -f "$CMAKE" ] || die "not an openauto tree: $CMAKE missing"

# The interface this bridge implements. If it is absent, the checkout
# is upstream f1x/aasdk-era openauto rather than openDsh's, and the
# bridge has nothing to attach to - better to say so now than to fail
# a forty minute build.
IFACE="$TREE/include/openauto/Service/IAndroidAutoInterface.hpp"
[ -f "$IFACE" ] || die "this openauto has no IAndroidAutoInterface.
       The bridge needs the openDsh fork. Check what install_openauto.sh cloned."

grep -q 'navigationTurnEvent' "$IFACE" \
    || die "IAndroidAutoInterface exists but has no navigationTurnEvent.
       This openauto is too old for the navigation channel."

# install_openauto.sh runs under sudo, so everything it built is owned
# by root. Checked up front, because the alternative is a bare
# "cp: Permission denied" after the script has already reported two
# green ticks, which reads like a half-finished install.
if [ ! -w "$TREE/autoapp" ] || [ ! -w "$MAIN" ] || [ ! -w "$CMAKE" ]; then
    die "$TREE is not writable by $(id -un).
       The installer built it as root, so this needs sudo too:

           sudo $0 $TREE

       The build afterwards needs it for the same reason:

           cd $TREE/build && sudo cmake .. && sudo make -j2"
fi

say "Applying FRANK navigation bridge to $TREE"

# ---------------------------------------------------------------- 1
say "[1/6] source files"
cp "$HERE/FrankNavBridge.hpp" "$TREE/autoapp/FrankNavBridge.hpp"
cp "$HERE/FrankNavBridge.cpp" "$TREE/autoapp/FrankNavBridge.cpp"
cp "$HERE/FrankScreen.hpp" "$TREE/autoapp/FrankScreen.hpp"
cp "$HERE/FrankScreen.cpp" "$TREE/autoapp/FrankScreen.cpp"
ok "autoapp/FrankNavBridge.{hpp,cpp}, autoapp/FrankScreen.{hpp,cpp}"

# ---------------------------------------------------------------- 2
say "[2/6] autoapp/CMakeLists.txt"
if grep -q 'FrankScreen.cpp' "$CMAKE"; then
    warn "already listed"
else
    cp "$CMAKE" "$CMAKE.frank-backup"
    # Insert directly after the autoapp.cpp entry in add_executable.
    python3 - "$CMAKE" <<'PY'
import sys, re
p = sys.argv[1]
s = open(p).read()
anchor = "add_executable(autoapp\n        autoapp.cpp\n"
if anchor not in s:
    sys.exit("could not find the add_executable(autoapp ... autoapp.cpp block")
added = ""
for name in ("FrankNavBridge.cpp", "FrankScreen.cpp"):
    if name not in s:
        added += "        %s\n" % name
open(p, "w").write(s.replace(anchor, anchor + added, 1))
PY
    ok "added FrankNavBridge.cpp and FrankScreen.cpp (backup: $(basename "$CMAKE").frank-backup)"
fi

# ---------------------------------------------------------------- 3
say "[3/6] autoapp/autoapp.cpp"
if grep -q 'FrankNavBridge' "$MAIN"; then
    warn "already registered"
else
    cp "$MAIN" "$MAIN.frank-backup"
    python3 - "$MAIN" <<'PY'
import sys
p = sys.argv[1]
s = open(p).read()

inc_anchor = '#include "openauto/Service/ServiceFactory.hpp"\n'
if inc_anchor not in s:
    sys.exit("could not find the ServiceFactory.hpp include")
s = s.replace(inc_anchor, inc_anchor + '#include "FrankNavBridge.hpp"\n', 1)

reg_anchor = ("    openauto::service::ServiceFactory serviceFactory"
              "(ioService, configuration);\n")
if reg_anchor not in s:
    sys.exit("could not find the ServiceFactory construction in main()")
s = s.replace(reg_anchor, reg_anchor + (
    "\n"
    "    // FRANK: hand navigation events to the dash. Held by\n"
    "    // shared_ptr because IAndroidAutoInterface derives from\n"
    "    // enable_shared_from_this; it lives as long as main does,\n"
    "    // which outlives every service that holds the raw pointer.\n"
    "    auto frankNavBridge = std::make_shared<frank::NavBridge>();\n"
    "    serviceFactory.setAndroidAutoInterface(frankNavBridge.get());\n"
    "\n"), 1)

open(p, "w").write(s)
PY
    ok "included and registered (backup: $(basename "$MAIN").frank-backup)"
fi

# ---------------------------------------------------------------- 4
say "[4/6] waiting screen"
# The screen between plugging a phone in and Android Auto connecting
# is Qt Designer XML, so the badge goes on and the warnings, the
# upstream link and the 12V power supply advert come off. See
# patch_splash.py for what stays and why.
python3 "$HERE/patch_splash.py" "$TREE"

# ---------------------------------------------------------------- 5
say "[5/6] wordmark font"
# The waiting screen sets FRANK in Orbitron, the same face the dash's
# boot screen uses. The browser gets it from the repo over HTTP; Qt
# can only use a font fontconfig knows about, so it goes in system-
# wide. If this step does not take, the wordmark falls back to the
# default sans rather than disappearing - the font list in
# patch_splash.py names a fallback on purpose - so a failure here is
# cosmetic and the script says so instead of stopping.
FONT_SRC="$HERE/../frontend/public/assets/fonts/Orbitron-Medium.ttf"
FONT_DIR="/usr/local/share/fonts/frank"

if [ ! -f "$FONT_SRC" ]; then
    warn "no Orbitron at $FONT_SRC - wordmark will use the fallback sans"
elif cmp -s "$FONT_SRC" "$FONT_DIR/Orbitron-Medium.ttf" 2>/dev/null; then
    ok "Orbitron already installed"
else
    install -d "$FONT_DIR"
    install -m 0644 "$FONT_SRC" "$FONT_DIR/Orbitron-Medium.ttf"
    fc-cache -f "$FONT_DIR" >/dev/null 2>&1 || true
    ok "Orbitron installed to $FONT_DIR"
fi

# Say now whether Qt will actually resolve it, rather than leaving it
# to be discovered on the screen in the car.
if command -v fc-match >/dev/null 2>&1; then
    if fc-match Orbitron 2>/dev/null | grep -qi orbitron; then
        ok "fontconfig resolves Orbitron"
    else
        warn "fontconfig does not resolve Orbitron - fallback sans will be used"
    fi
fi

# ---------------------------------------------------------------- 6
say "[6/6] video focus (Android Auto's Exit button)"
# Upstream logs the focus mode the phone asks for and then replies
# FOCUSED regardless, so pressing Exit leaves OpenAuto's window up
# over the cluster with nothing in it. This makes it answer what was
# asked and record which way it went; openauto-launcher minimises or
# restores the windows to match.
python3 "$HERE/patch_videofocus.py" "$TREE"

echo
echo -e "${GREEN}Applied.${NC} Now build:"
echo
echo "    cd $TREE/build && cmake .. && make -j2"
echo
echo "Then, with the dash backend running, check the wiring without a"
echo "phone by posting a turn by hand:"
echo
echo "    curl -s -X POST localhost:8001/api/navigation/status \\"
echo "         -H 'Content-Type: application/json' -d '{\"status\":1}'"
echo "    curl -s -X POST localhost:8001/api/navigation/turn \\"
echo "         -H 'Content-Type: application/json' \\"
echo "         -d '{\"maneuver_type\":4,\"maneuver_direction\":1,\"street_name\":\"Test St\"}'"
echo "    curl -s -X POST localhost:8001/api/navigation/distance \\"
echo "         -H 'Content-Type: application/json' \\"
echo "         -d '{\"meters\":402,\"seconds\":48,\"unit\":6}'"
echo
echo "An arrow should appear bottom left and clear itself ten seconds"
echo "after you stop posting. That exercises everything except aasdk."
echo
echo "To undo:  mv autoapp.cpp.frank-backup autoapp.cpp (same for CMakeLists.txt)"
