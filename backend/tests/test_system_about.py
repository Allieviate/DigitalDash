"""What the dash is, and whether it is current.

The update check is pure given an opener, so the network never runs
here. What is being pinned is the judgement around it: that an
unknown local build is not reported as up to date, and that a failure
never puts the raw exception on a screen in a car park.
"""

import json
import io

import system_about


class _FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()
        return False


def _opener_returning(payload):
    def opener(url, timeout=None):
        opener.seen = {"url": url, "timeout": timeout}
        return _FakeResponse(json.dumps(payload).encode())
    opener.seen = None
    return opener


def _opener_raising(exc):
    def opener(url, timeout=None):
        raise exc
    return opener


HEAD = "f87b5db1234567890abcdef1234567890abcdef1"
PAYLOAD = {"sha": HEAD, "commit": {"committer": {"date": "2026-12-29T09:19:33Z"}}}


def test_reports_behind_when_the_head_has_moved():
    out = system_about.check_for_update("a2c4661", opener=_opener_returning(PAYLOAD))
    assert out["ok"] is True
    assert out["behind"] is True
    assert out["head"] == "f87b5db"


def test_reports_current_when_the_short_commit_matches_the_head():
    out = system_about.check_for_update("f87b5db", opener=_opener_returning(PAYLOAD))
    assert out["ok"] is True
    assert out["behind"] is False


def test_an_unknown_build_is_not_reported_as_current():
    """The one answer that could stop someone pulling a fix they need.

    A build that cannot name itself cannot be compared against
    anything, so "behind" is None - neither current nor out of date -
    and the reason says which.
    """
    for unknown in (None, "", "unknown"):
        out = system_about.check_for_update(unknown, opener=_opener_returning(PAYLOAD))
        assert out["ok"] is True
        assert out["behind"] is None
        assert out["behind"] is not False
        assert "commit" in out["reason"]


def test_asks_about_the_branch_the_dash_is_built_from():
    opener = _opener_returning(PAYLOAD)
    system_about.check_for_update("a2c4661", opener=opener)
    assert system_about.UPDATE_REPO in opener.seen["url"]
    assert opener.seen["url"].endswith(system_about.UPDATE_BRANCH)


def test_passes_a_timeout_short_enough_for_a_car():
    opener = _opener_returning(PAYLOAD)
    system_about.check_for_update("a2c4661", opener=opener)
    assert opener.seen["timeout"] == system_about.UPDATE_TIMEOUT_S
    assert system_about.UPDATE_TIMEOUT_S <= 10


def test_a_network_failure_is_a_fixed_phrase_not_the_exception():
    """urllib puts the full URL in its errors, and here that can be a
    proxy address. Nothing in an exception is worth putting on a
    dashboard."""
    secret = "https://user:token@proxy.internal:8080/path"
    out = system_about.check_for_update(
        "a2c4661", opener=_opener_raising(RuntimeError(secret))
    )
    assert out["ok"] is False
    assert out["reason"] == "Could not reach GitHub"
    assert "proxy.internal" not in json.dumps(out)
    assert "token" not in json.dumps(out)


def test_an_unreadable_answer_is_not_mistaken_for_an_answer():
    for junk in ({}, {"sha": None}, {"sha": ""}, {"nope": 1}):
        out = system_about.check_for_update("a2c4661", opener=_opener_returning(junk))
        assert out["ok"] is False


def test_it_never_claims_to_have_applied_anything():
    """Read-only by construction. A dashboard that can rewrite itself
    unattended on a car is not a feature anybody asked for."""
    out = system_about.check_for_update("a2c4661", opener=_opener_returning(PAYLOAD))
    assert "applied" not in out
    assert "updated" not in out


def test_about_reports_the_machine_without_needing_a_pi():
    out = system_about.about()
    for key in ("os", "kernel", "arch", "python", "hostname", "uptime_seconds",
                "disk", "can"):
        assert key in out
    # board is None off a Pi, and that is a real answer, not a gap to fill
    assert "board" in out
