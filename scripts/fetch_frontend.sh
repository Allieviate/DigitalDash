#!/usr/bin/env bash
#
# Fetch the prebuilt frontend instead of building it on the Pi.
#
# A craco build on a Pi 5 takes about ten minutes, with the dash down
# for most of it. The same build runs on a GitHub runner in well under
# a minute (.github/workflows/frontend.yml), so this downloads the
# result instead.
#
#   ./scripts/fetch_frontend.sh          fetch and swap in the bundle
#   ./scripts/fetch_frontend.sh --check  say what would happen, change nothing
#
# Falls back to telling you to build locally rather than leaving you
# with no dash. It never deletes the old bundle until the new one is
# on disk and has been looked at.

set -euo pipefail

REPO="Allieviate/DigitalDash"
TAG="frontend-latest"
ASSET="frontend-build.tar.gz"
URL="https://github.com/${REPO}/releases/download/${TAG}/${ASSET}"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD="${HERE}/frontend/build"

CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

say()  { printf '  %s\n' "$*"; }
fail() { printf '\n!! %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null || fail "curl is not installed."
command -v tar  >/dev/null || fail "tar is not installed."

printf '\nFetching the prebuilt frontend\n'
say "from  ${URL}"
say "into  ${BUILD}"

if [ "$CHECK" = "1" ]; then
    code=$(curl -s -o /dev/null -w '%{http_code}' -L -I "$URL" || echo 000)
    say "release responds: ${code}"
    [ "$code" = "200" ] && say "A fetch would work." \
                        || say "A fetch would NOT work - build locally instead."
    exit 0
fi

TMP="$(mktemp -d)"
# Keep the old bundle until the new one is proven. An interrupted
# download must not be able to leave the dash with no frontend at all.
trap 'rm -rf "$TMP"' EXIT

say "downloading..."
curl -fsSL "$URL" -o "${TMP}/${ASSET}" || fail \
"Could not download the bundle.

 The release may not exist yet. It is published by the frontend
 workflow, which you can run by hand from the repo's Actions tab
 (frontend -> Run workflow) or by pushing to Version-3. Check that
 the run's 'publish' job actually ran rather than skipping - a
 skipped publish is why this 404s while the build looks green.

 Build locally instead:
   cd frontend && npm run build && cd .."

size=$(du -h "${TMP}/${ASSET}" | cut -f1)
say "got ${size}"

mkdir -p "${TMP}/unpacked"
tar -xzf "${TMP}/${ASSET}" -C "${TMP}/unpacked" || fail "The archive would not unpack."

# Same check the workflow makes, repeated here, because the thing that
# matters is what landed on this disk rather than what was built.
[ -f "${TMP}/unpacked/index.html" ] || fail "No index.html in the bundle - refusing to install it."
js=$(find "${TMP}/unpacked/static/js" -name '*.js' 2>/dev/null | wc -l)
[ "$js" -ge 1 ] || fail "No javascript in the bundle - refusing to install it."
say "verified: index.html + ${js} js files"

if [ -d "$BUILD" ]; then
    BACKUP="${BUILD}.previous"
    rm -rf "$BACKUP"
    mv "$BUILD" "$BACKUP"
    say "previous bundle kept at $(basename "$BACKUP")"
fi

mkdir -p "$(dirname "$BUILD")"
mv "${TMP}/unpacked" "$BUILD"

printf '\nDone. Restart the kiosk to pick it up:\n'
printf '  sudo systemctl restart frank-kiosk\n\n'
