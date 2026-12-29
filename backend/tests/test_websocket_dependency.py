"""The WebSocket the cluster opens has to be servable.

server.py has served /api/ws/vehicle-data for a long time and the
frontend opens it on every load, but plain `uvicorn` ships no
WebSocket protocol implementation - the handshake comes back 404 and
the frontend quietly falls back to polling sixty times a second.

Nothing caught it because nothing opened the socket. A missing extra
is invisible to every test that only exercises HTTP routes, and the
fallback is good enough that the dash looks like it works.

So this asserts the declaration rather than the behaviour: cheap,
runs everywhere, and fails the moment someone trims the extra back to
plain uvicorn to make an install smaller.
"""

import pathlib
import re

REQUIREMENTS = pathlib.Path(__file__).resolve().parents[1] / "requirements.txt"


def _active_lines():
    for raw in REQUIREMENTS.read_text().splitlines():
        line = raw.strip()
        if line and not line.startswith("#"):
            yield line


def test_requirements_declare_websocket_support():
    """uvicorn[standard], or an explicit protocol library."""
    lines = list(_active_lines())
    uvicorn_lines = [l for l in lines if l.lower().startswith("uvicorn")]
    assert uvicorn_lines, "uvicorn is not declared at all"

    has_standard = any("[standard]" in l for l in uvicorn_lines)
    has_explicit = any(
        re.match(r"^(websockets|wsproto)\b", l, re.I) for l in lines
    )
    assert has_standard or has_explicit, (
        "requirements.txt declares plain uvicorn, which cannot serve a "
        "WebSocket. server.py defines /api/ws/vehicle-data and the "
        "cluster opens it on every load; without this the handshake "
        "404s and the dash polls 60x/sec instead."
    )


def test_the_route_this_protects_still_exists():
    """If the endpoint ever goes, this guard should be reconsidered.

    Reading the source rather than importing server, which drags in
    the whole app and its signal source for a one-line question.
    """
    server = (REQUIREMENTS.parent / "server.py").read_text()
    assert 'websocket("/ws/vehicle-data")' in server, (
        "the WebSocket route is gone - if that was deliberate, this "
        "file and the [standard] extra can go with it"
    )
