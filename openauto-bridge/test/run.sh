#!/bin/bash
#
# Exercise the navigation bridge without a Pi, without aasdk, and
# without a phone.
#
# The stubs under stub/ stand in for openauto and the three protobuf
# messages, with the same accessor names the real ones generate
# (street_name, maneuvertype, maneuverdirection, roundaboutexitnumber,
# meters, timetostepseconds, distanceunit). So this compiles the real
# bridge against the real call shapes and runs it against a real
# socket - everything except the aasdk link.
#
# What it proves, and what each case is actually for:
#
#   - street names full of quotes, backslashes, newlines and a NUL
#     still come out as parseable JSON
#   - valid UTF-8 survives intact (accents, CJK)
#   - invalid UTF-8 is dropped rather than poisoning the document,
#     which would otherwise show up as "navigation just never works"
#     with nothing in any log pointing at a street sign
#   - a 5000-character name is capped
#   - 500 distance events in a burst neither block the caller nor
#     produce 500 posts; the newest wins
#   - a turn is always posted before the distance behind it
#   - with no backend listening: no crash, no hang, one warning
#
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

PORT=8099
g++ -std=c++14 -Wall -Wextra -Werror -I stub -I .. \
    drive.cpp ../FrankNavBridge.cpp -o /tmp/frank-nav-drive -lpthread
echo "compiled clean"

pkill -f "openauto-bridge/test/catcher.py" 2>/dev/null || true
python3 catcher.py > /tmp/frank-nav-caught.jsonl 2>&1 &
CATCHER=$!
trap 'kill $CATCHER 2>/dev/null || true' EXIT
sleep 1

/tmp/frank-nav-drive "$PORT"
sleep 0.5

python3 - <<'PY'
import json
rows = [json.loads(l) for l in open('/tmp/frank-nav-caught.jsonl') if l.strip().startswith('{')]
fail = []

if not all(r['ok'] for r in rows):
    fail.append('some posts were not parseable JSON')

turns = [r['body']['street_name'] for r in rows if r['path'].endswith('/turn')]
if 'He said "go"\\ now\n\tX\x00Y' not in turns:
    fail.append('escaping lost something')
if 'Calle Pe\u00f1asco / Caf\u00e9 M\u00fcnster \u65e5\u672c' not in turns:
    fail.append('valid UTF-8 did not survive')
if 'ABCDE' not in turns:
    fail.append('invalid UTF-8 was not cleanly dropped')
if not any(len(t) == 256 and set(t) == {'Z'} for t in turns):
    fail.append('long name was not capped at 256')

dist = [r for r in rows if r['path'].endswith('/distance')]
if len(dist) > 20:
    fail.append(f'flood was not coalesced: {len(dist)} distance posts')

paths = [r['path'] for r in rows]
last_turn = len(paths) - 1 - paths[::-1].index('/api/navigation/turn')
last_dist = len(paths) - 1 - paths[::-1].index('/api/navigation/distance')
if last_turn > last_dist:
    fail.append('distance was posted before its turn')

print(f"{len(rows)} posts, {len(dist)} of them distance")
if fail:
    for f in fail: print("FAIL:", f)
    raise SystemExit(1)
print("all checks passed")
PY

echo
echo "--- with no backend listening ---"
kill $CATCHER 2>/dev/null || true
sleep 0.7
timeout 25 /tmp/frank-nav-drive "$PORT" > /dev/null 2>/tmp/frank-nav-down.log || {
    echo "FAIL: crashed or hung with no backend"; exit 1; }
WARNINGS=$(grep -c 'warning' /tmp/frank-nav-down.log || true)
echo "survived, $WARNINGS warning(s) logged"
[ "$WARNINGS" -le 2 ] || { echo "FAIL: log flooded"; exit 1; }
echo
echo "OK"
