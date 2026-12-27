"""The backend can actually start.

This is the backend's answer to the frontend's mount tests, and it
exists for the same reason they do.

#138: the cluster compiled, 206 tests passed, and the screen went
black, because the suite was all pure functions and nothing had ever
rendered the component. The mount tests were the fix.

#161: the backend compiled, 473 tests passed, and the dash froze with
every value stuck, because `pairing_agent = PairingAgent()` was added
at module scope without its import. `py_compile` passed - a missing
name is a runtime error, not a syntax one - and the suite passed
because nothing in it imported server.py.

So: import it. Almost nothing is asserted about behaviour and
everything about existence, which is the whole class - a missing
import, a name used before it is defined, a decorator referring to
something that moved, a module-level call that throws.

Deliberately NOT skipped when FastAPI is absent. A skip here would
reproduce the exact failure this is meant to catch: a test that looks
green while checking nothing. fastapi, uvicorn and pydantic are all
pinned in requirements.txt, so an environment that runs the backend's
tests is expected to have them.
"""

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="module")
def server():
    """The real module, imported the way uvicorn imports it."""
    try:
        import server as module
    except ImportError as exc:  # pragma: no cover - environment problem
        pytest.fail(
            "backend/server.py could not be imported, which is how the dash "
            f"dies at startup: {exc}. If a dependency is missing, install "
            "requirements.txt rather than skipping this test."
        )
    return module


def api_paths(server):
    """Every registered path, however FastAPI chose to nest the router.

    Walking app.routes directly is not enough: including a router
    produces an _IncludedRouter whose own routes live behind
    .original_router, and a naive walk reports zero routes on an app
    that has forty. That is a confident wrong answer, which is worse
    than an error.
    """
    from fastapi.routing import APIRoute

    found = set()

    def walk(routes):
        for route in routes:
            if isinstance(route, APIRoute):
                found.add(route.path)
            inner = getattr(route, "original_router", None)
            if inner is not None:
                walk(inner.routes)
            nested = getattr(route, "routes", None)
            if nested:
                walk(nested)

    walk(server.app.routes)
    walk(server.app.router.routes)
    return found


def test_the_module_imports():
    """The one that would have caught #161."""
    import server  # noqa: F401


def test_the_app_exists(server):
    assert server.app is not None


def test_the_pairing_agent_was_constructed(server):
    # The exact line that failed: it is built at module scope, so an
    # absent import takes the whole backend down rather than one route.
    from bt_agent import PairingAgent

    assert isinstance(server.pairing_agent, PairingAgent)


def test_it_registers_a_realistic_number_of_routes(server):
    paths = api_paths(server)
    assert len(paths) > 20, f"only {len(paths)} routes - the router did not mount"


@pytest.mark.parametrize("path", [
    # Every path the frontend calls. A route renamed on one side and
    # not the other is a dead button, which looks like a bug in the
    # hardware rather than in the wiring.
    "/api/system/wifi",
    "/api/system/wifi/scan",
    "/api/system/wifi/saved",
    "/api/system/wifi/join",
    "/api/system/wifi/forget",
    "/api/system/wifi/radio",
    "/api/system/bluetooth",
    "/api/system/bluetooth/devices",
    "/api/system/bluetooth/power",
    "/api/system/bluetooth/discoverable",
    "/api/system/bluetooth/pairable",
    "/api/system/bluetooth/trust",
    "/api/system/bluetooth/forget",
    "/api/system/bluetooth/pairing",
    "/api/system/bluetooth/pairing/start",
    "/api/system/bluetooth/pairing/stop",
    "/api/system/bluetooth/pairing/answer",
    "/api/system/bluetooth/pairing/clear",
])
def test_the_frontend_has_something_to_call(server, path):
    assert path in api_paths(server), f"{path} is not registered"


def test_the_retired_device_routes_stayed_retired(server):
    # #156 removed these. A re-import of the old module would bring
    # them back silently.
    paths = api_paths(server)
    assert not any("device-preferences" in p for p in paths)
    assert "/api/dhu/devices" not in paths


def test_the_theme_routes_stayed_retired(server):
    # The frontend half went in #163 - nothing called useTheme, so the
    # theme could never change from type_r. The backend half had never
    # had a caller at all. Pinned because a route with no caller is
    # exactly the kind of thing that gets re-added by a merge and then
    # sits there for months looking load-bearing.
    paths = api_paths(server)
    assert not any("/themes" in p for p in paths), (
        f"theme routes are back: {[p for p in paths if '/themes' in p]}"
    )


def test_the_android_auto_launcher_routes_survived(server):
    # Kept deliberately when the device-preference ones went.
    paths = api_paths(server)
    for path in ("/api/dhu/start", "/api/dhu/stop", "/api/dhu/status"):
        assert path in paths
