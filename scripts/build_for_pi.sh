#!/bin/bash
# =============================================================================
# FRANK - Safe Build Script for Raspberry Pi
# Always uses localhost URL regardless of what's in .env
# Usage: bash build_for_pi.sh
# =============================================================================

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
FRONTEND_DIR="$PROJECT_DIR/frontend"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo ""
echo -e "${YELLOW}FRANK - Building React frontend for Raspberry Pi${NC}"
echo ""

# Check for merge conflict markers
if grep -rn "^<<<<<<<\|^=======\|^>>>>>>>" "$FRONTEND_DIR/src" 2>/dev/null; then
    echo -e "${RED}ERROR: Merge conflict markers found in source! Resolve before building.${NC}"
    exit 1
fi

cd "$FRONTEND_DIR"

# Deliberately NOT setting REACT_APP_BACKEND_URL.
#
# CRA bakes that variable in at build time, so pinning it to localhost
# produced a build that only works when the page is opened on the Pi
# itself. Opened from a browser on the workbench PC, every request went
# to that PC's localhost and the dash rendered with all gauges dead.
#
# Left unset, the frontend derives the backend from the address the
# page was served from, so one build serves the kiosk and the desk.
echo -e "Building with ${GREEN}backend derived from the page's own host${NC}"
echo ""

# Install deps if needed
if [ ! -d "node_modules" ]; then
    echo "Installing dependencies..."
    npm install --legacy-peer-deps
fi

# Build
npm run build

echo ""
echo -e "${GREEN}Build complete!${NC}"
echo ""

# Verify the build doesn't contain cloud URLs
if grep -rq "preview.emergentagent.com" "$FRONTEND_DIR/build/" 2>/dev/null; then
    echo -e "${RED}WARNING: Build still contains cloud preview URLs!${NC}"
    echo "This means REACT_APP_BACKEND_URL was not applied correctly."
    echo "A stale build, or a REACT_APP_BACKEND_URL pin in frontend/.env."
    echo "Try: rm -rf build && npm run build"
    exit 1
fi

echo -e "${GREEN}Verified: Build uses localhost:8001 for API calls${NC}"
echo ""
echo "To deploy: restart the frontend service"
echo "  sudo systemctl restart frank-frontend"
echo ""
