"""Shared setup for the tests that talk to a running backend over HTTP.

These are integration tests, not unit tests. They need a server. That
is a legitimate thing for a test to need - the endpoints they cover are
the DHU and Android Auto surface, which is mostly plumbing between
processes and is exactly the sort of thing a unit test cannot see.

What they must not do is *fail* when no server is running. A failure
means "this is broken"; "nothing was listening" means the test did not
run at all. Reporting the second as the first is how 46 tests came to
look like dead weight for long enough to reach the backlog as "stale
test files" - they were not stale, they were unreachable, and deleting
them would have thrown away the only coverage of the endpoints that
turned out to be broken.

So: resolve a real URL, check once whether anything answers, and skip
with an explanation if not.
"""

import os

import pytest
import requests

DEFAULT_BASE_URL = "http://localhost:8001"


def resolve_base_url() -> str:
    """Where the backend under test is.

    This used to read REACT_APP_BACKEND_URL with an empty-string
    fallback. Two things wrong with that. It is a Create React App
    build variable, which has no business deciding what a Python test
    talks to; and setup_pi.sh actively retires it, so the fallback was
    the only path that ever ran. Every request then went to the URL
    '/api/vehicle-data' with no scheme, and requests refused it.

    An empty base is never useful here, so there is no empty fallback.
    """
    explicit = os.environ.get("FRANK_TEST_BASE_URL", "").strip()
    return (explicit or DEFAULT_BASE_URL).rstrip("/")


BASE_URL = resolve_base_url()

# Cached across modules so a whole suite costs one probe, not one per file.
_server_state = {"checked": False, "reachable": False, "detail": ""}


def _probe() -> None:
    if _server_state["checked"]:
        return
    _server_state["checked"] = True
    try:
        response = requests.get(f"{BASE_URL}/api/", timeout=3)
        # Any answer means something is listening and routing. A 404 on
        # this particular path is still a live server.
        _server_state["reachable"] = response.status_code < 500
        _server_state["detail"] = f"HTTP {response.status_code}"
    except requests.RequestException as exc:
        _server_state["reachable"] = False
        _server_state["detail"] = f"{type(exc).__name__}: {exc}"


def require_server() -> None:
    """Skip the calling module unless a backend is actually answering.

    Call at module level, under the imports.
    """
    _probe()
    if _server_state["reachable"]:
        return

    pytest.skip(
        f"No backend answering at {BASE_URL} ({_server_state['detail']}).\n"
        "These are integration tests and need a running server.\n"
        "  Start one:  cd backend && uvicorn server:app --port 8001\n"
        "  Elsewhere:  FRANK_TEST_BASE_URL=http://<host>:8001 pytest tests/",
        allow_module_level=True,
    )
