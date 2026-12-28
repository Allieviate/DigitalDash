"""The two audit findings that waited for the owner to be at the Pi.

Both were deliberately left alone overnight for the same reason: they
change how things RUN on the Pi rather than what the code computes, so
a mistake in either shows up as a dead dash at four in the morning
with nobody awake to see it. #161 is the precedent - the backend
would not start at all, and nothing caught it until someone looked at
the screen.

These tests pin the fixes so neither quietly reverts.
"""

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SERVER = REPO / "backend" / "server.py"
CAN_UNIT = REPO / "scripts" / "frank-can.service"
CAN_SCRIPT = REPO / "scripts" / "can_up.sh"


def _strip_comments(text):
    """Drop whole-line comments so prose about a setting is not read
    as the setting. Both files below explain themselves at length,
    and every phrase being searched for appears in that prose."""
    return "\n".join(
        l for l in text.split("\n") if not l.lstrip().startswith("#")
    )


class TestCors:
    """`allow_credentials=True` with `allow_origins=['*']` is the one
    combination worse than either half on its own.

    The spec forbids returning `*` alongside credentials, so Starlette
    echoes the requesting Origin instead - meaning any page the kiosk
    browser visits could call this API with credentials and read the
    replies. Nothing here uses credentials, so turning it off costs
    nothing.
    """

    def test_credentials_are_off(self):
        src = _strip_comments(SERVER.read_text())
        assert "allow_credentials=False" in src
        assert "allow_credentials=True" not in src

    def test_nothing_actually_uses_credentials(self):
        """The reason the fix is free. If this ever fails, the CORS
        setting is not the thing to change first - work out what
        started sending credentials and whether it should."""
        backend = " ".join(
            p.read_text() for p in (REPO / "backend").glob("*.py")
        )
        for marker in ("set_cookie", "Depends(oauth", "HTTPBearer"):
            assert marker not in backend, f"{marker} appeared; revisit CORS"

    def test_origins_stay_overridable(self):
        """Left permissive on purpose. apiUrl.js derives the backend
        from window.location.hostname so one build serves the kiosk on
        localhost and the workbench by IP, and survives DHCP moving
        the Pi. A pinned list has to guess all three and goes stale -
        the #161 failure mode. CORS_ORIGINS still overrides."""
        src = _strip_comments(SERVER.read_text())
        assert "CORS_ORIGINS" in src


class TestCanUnitPrivilege:
    """The unit runs as root with ExecStart inside a user-owned
    checkout, so write access to the checkout was write access to
    root. It cannot simply drop to a normal user, because bringing a
    CAN interface up needs CAP_NET_ADMIN - so it keeps that one
    capability and loses the rest.
    """

    def unit(self):
        return _strip_comments(CAN_UNIT.read_text())

    def test_keeps_only_the_capability_it_needs(self):
        u = self.unit()
        assert "CapabilityBoundingSet=CAP_NET_ADMIN" in u
        assert "AmbientCapabilities=CAP_NET_ADMIN" in u

    def test_cannot_gain_more(self):
        assert "NoNewPrivileges=yes" in self.unit()

    def test_carries_no_filesystem_protection(self):
        """Deliberately absent. ProtectSystem=strict and
        ProtectHome=read-only were both in the first version and the
        unit failed on the Pi with status 126, "found but could not be
        executed" - can_up.sh lives under /home and both directives
        reach it. Which one did it is unconfirmed, so neither comes
        back until it has been bisected off the car.

        This test exists so the pair cannot be reintroduced by someone
        tidying the unit without reading why they left."""
        u = self.unit()
        assert "ProtectSystem=" not in u
        assert "ProtectHome=" not in u

    def test_the_script_still_only_needs_net_admin(self):
        """The hardening above is only safe while this stays true. If
        can_up.sh grows a modprobe or writes outside sysfs, the
        capability set has to grow with it - and this is the test that
        should fail rather than the bus silently staying down."""
        body = _strip_comments(CAN_SCRIPT.read_text())
        for forbidden in ("modprobe", "insmod", "dtoverlay", "mount ", "chmod ", "chown "):
            assert forbidden not in body, (
                f"can_up.sh now runs {forbidden!r}; CAP_NET_ADMIN alone "
                "may no longer be enough"
            )

    def test_privileged_work_is_still_one_ip_link_call(self):
        body = _strip_comments(CAN_SCRIPT.read_text())
        setters = re.findall(r"^\s*ip link set\b", body, re.M)
        assert len(setters) == 1, (
            f"expected one privileged ip-link call, found {len(setters)}"
        )

    def test_dropping_root_entirely_is_recorded_as_still_open(self):
        """Deliberately not done in the same change: `User=` needs
        setup_pi.sh to template a second value, and getting it wrong
        leaves the bus down with the dash reporting no ECU."""
        raw = CAN_UNIT.read_text()
        assert "User=" not in _strip_comments(raw), (
            "User= was added; this test and the note above should go too"
        )
        assert "Still to do" in raw
