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
    """Reverted. The unit is back to the one that worked.

    #186 added CapabilityBoundingSet/AmbientCapabilities/
    NoNewPrivileges plus a filesystem set, and the CAN link died on
    the owner's Pi immediately with status 126, "found but could not
    be executed". #187 removed the filesystem half on the theory that
    ProtectHome= or ProtectSystem= was blocking it. It failed again,
    identically, which ruled that theory out.

    The remaining suspect, and it fits every symptom:
    CapabilityBoundingSet=CAP_NET_ADMIN drops CAP_DAC_OVERRIDE and
    CAP_DAC_READ_SEARCH. Those are what let root ignore file
    permission bits. Raspberry Pi OS creates home directories mode
    0700, so without them root cannot traverse /home/fran at all -
    and the script lives three levels inside it.

    That also explains why removing the filesystem protections
    changed nothing: they were never the cause.

    Unverified, because verifying it means failing the car's only CAN
    link a third time. `ls -ld /home/fran` settles it in one command,
    off the critical path.

    Re-landing this needs the script somewhere root can reach without
    CAP_DAC_OVERRIDE - /usr/local/lib/frank/ or similar - which is a
    setup_pi.sh change, not a unit edit. Until then the audit finding
    stands open and is recorded as such in project-state.
    """

    def unit(self):
        return _strip_comments(CAN_UNIT.read_text())

    def test_carries_no_hardening_at_all(self):
        """The whole point of the revert. Anything added back here
        has to be tested against a real systemd on a real Pi first -
        every assertion in #186 read this file as text, and a unit
        that parses perfectly can still refuse to execute."""
        u = self.unit()
        for directive in ("CapabilityBoundingSet=", "AmbientCapabilities=",
                          "NoNewPrivileges=", "ProtectSystem=", "ProtectHome=",
                          "PrivateTmp=", "ProtectKernelModules="):
            assert directive not in u, (
                f"{directive} is back. It took the CAN bus down twice. "
                "Test it on hardware before this test is allowed to change."
            )

    def test_the_script_is_still_executable_in_git(self):
        """Ruled out early and worth keeping ruled out."""
        import subprocess
        out = subprocess.run(["git", "ls-files", "-s", "scripts/can_up.sh"],
                             cwd=REPO, capture_output=True, text=True).stdout
        assert out.startswith("100755"), f"can_up.sh is no longer executable: {out}"

    def test_privileged_work_is_still_one_ip_link_call(self):
        body = _strip_comments(CAN_SCRIPT.read_text())
        setters = re.findall(r"^\s*ip link set\b", body, re.M)
        assert len(setters) == 1, (
            f"expected one privileged ip-link call, found {len(setters)}"
        )
