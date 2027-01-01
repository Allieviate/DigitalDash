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

    def test_capabilities_are_bounded_now_that_the_path_is_fixed(self):
        """LANDED, after the prerequisite was confirmed on hardware.

        The guard this replaces asserted the unit carried NO
        hardening, because #186 and #187 both took the CAN bus down
        with status 126. The cause was CapabilityBoundingSet dropping
        CAP_DAC_READ_SEARCH while ExecStart pointed three levels
        inside a 0700 home.

        That was fixed separately and proved on the owner's Pi before
        these directives arrived:

            Process: 2437 ExecStart=/usr/local/lib/frank/can_up.sh
                     (code=exited, status=0/SUCCESS)
            can0: <NOARP,UP,LOWER_UP>  bitrate 500000

        So the traversal problem was gone BEFORE the bounding, rather
        than being fixed at the same time as it.
        """
        u = self.unit()
        assert 'CapabilityBoundingSet=CAP_NET_ADMIN' in u
        assert 'AmbientCapabilities=CAP_NET_ADMIN' in u
        assert 'NoNewPrivileges=yes' in u
        # And only that capability. CAP_NET_ADMIN is the whole job.
        assert 'CapabilityBoundingSet=CAP_NET_ADMIN\n' in u + '\n'

    def test_it_runs_from_the_root_owned_copy(self):
        """The bounding is only safe because of this. If ExecStart
        ever points back into the checkout while the capability set
        is bounded, that is #186 exactly."""
        u = self.unit()
        assert 'ExecStart=/usr/local/lib/frank/can_up.sh' in u
        assert '__PROJECT_DIR__/scripts/can_up.sh' not in u

    def test_filesystem_protections_are_still_held_back(self):
        """DELIBERATE, and the reason matters.

        #186 added capabilities and a filesystem set together, and
        when it failed there was no way to tell which half did it.
        #187 removed the filesystem half and it failed identically -
        which is the only reason the real cause was ever found.

        One change at a time, each confirmed on hardware. These land
        after the capability set is seen working on the Pi, not
        alongside it."""
        u = self.unit()
        for directive in ("ProtectSystem=", "ProtectHome=", "PrivateTmp=",
                          "ProtectKernelTunables=", "RestrictAddressFamilies=",
                          "SystemCallFilter="):
            assert directive not in u, (
                f"{directive} landed with the capability set. #186 did "
                "exactly that and nobody could tell which half broke the "
                "CAN bus. Land it on its own, after the capabilities are "
                "confirmed working on hardware."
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


class TestCorsOriginRegex:
    """CORS was '*' with a comment saying the fix was an origin regex
    for loopback plus the private ranges. This is that regex under
    test.

    The exposure '*' carried was not theoretical. The dash answers
    /system POST endpoints, reads settings, and sits on a car's
    network. With '*' any page the kiosk browser visited could call
    it and read the replies.
    """

    def _rx(self):
        import re
        import server
        return re.compile(server.LOCAL_ORIGIN_REGEX)

    def test_allows_every_address_dhcp_can_hand_out(self):
        """The reason a fixed LIST was rejected: apiUrl.js derives the
        backend from window.location.hostname so one build serves the
        kiosk on localhost and a workbench browser on the Pi's
        address. A list goes stale on the next lease - #161, every
        call refused and the dash static. A range does not."""
        rx = self._rx()
        for origin in [
            'http://localhost', 'http://localhost:3000',
            'http://127.0.0.1:8001', 'http://[::1]:3000',
            'http://10.0.0.5', 'http://10.255.255.254:3000',
            'http://172.16.3.9', 'http://172.31.255.254:80',
            'http://192.168.1.42', 'http://192.168.4.7:3000',
            'http://169.254.10.1',          # laptop plugged straight in
            'http://frank.local', 'http://frank.local:3000',
        ]:
            assert rx.match(origin), origin

    def test_refuses_every_public_origin(self):
        """Which is the entire exposure."""
        rx = self._rx()
        for origin in [
            'http://evil.com', 'https://evil.com',
            'http://1.2.3.4', 'http://11.0.0.1',
            'http://emergent.sh',
        ]:
            assert not rx.match(origin), origin

    SUFFIX_ATTACKS = [
        'http://192.168.1.1.evil.com',
        'http://localhost.evil.com',
        'http://127.0.0.1.evil.com',
        'http://frank.local.evil.com',
        'http://[::1].evil.com',
    ]

    def test_suffix_attacks_under_starlettes_own_matcher(self):
        """Starlette calls fullmatch, which is what actually stops
        these - not the ^ and $. Checked the way the middleware
        really evaluates it, so the test cannot pass for a reason
        the production path does not share."""
        rx = self._rx()
        for origin in self.SUFFIX_ATTACKS:
            assert not rx.fullmatch(origin), origin

    def test_the_anchors_hold_under_search_too(self):
        """The anchors are redundant for Starlette and kept anyway,
        because a pattern this shape gets reused: drop them and a
        caller using search hands every private-looking suffix to
        anyone.

        A first version of this test used re.match, which anchors
        the start by itself - so deleting the leading ^ changed
        nothing it could see, and a break test walked straight
        through. search is what makes both anchors load-bearing."""
        rx = self._rx()
        for origin in self.SUFFIX_ATTACKS:
            assert not rx.search(origin), origin
        for origin in ['http://evil.com/http://localhost',
                       'https://evil.com#http://192.168.1.1']:
            assert not rx.search(origin), origin

    def test_private_range_boundaries(self):
        """172.16-31 is the private block. 172.15 and 172.32 are
        public, and a lazy 172\\. would hand both to anyone."""
        rx = self._rx()
        assert rx.match('http://172.16.0.1')
        assert rx.match('http://172.31.0.1')
        assert not rx.match('http://172.15.0.1')
        assert not rx.match('http://172.32.0.1')

    def test_https_is_absent_deliberately(self):
        """Nothing here serves TLS, so an https origin reaching this
        API means something unexpected is in front of it."""
        rx = self._rx()
        assert not rx.match('https://localhost:3000')
        assert not rx.match('https://192.168.1.42')

    def test_star_is_gone_from_the_source(self):
        import pathlib
        src = pathlib.Path(__file__).resolve().parents[1].joinpath('server.py').read_text()
        assert "os.environ.get('CORS_ORIGINS', '*')" not in src
        assert 'allow_origin_regex=LOCAL_ORIGIN_REGEX' in src

    def test_an_explicit_list_still_wins(self):
        """CORS_ORIGINS is a deliberate act and should override the
        regex rather than being intersected with it."""
        import pathlib
        src = pathlib.Path(__file__).resolve().parents[1].joinpath('server.py').read_text()
        assert "_cors_env = os.environ.get('CORS_ORIGINS', '').strip()" in src
        assert 'if _cors_env:' in src


class TestCanScriptIsReachableByBoundedRoot:
    """The PREREQUISITE for hardening frank-can, landing on its own.

    Bounding the unit to CAP_NET_ADMIN was tried in #186 and #187 and
    took the car's only CAN link down both times, status 126. The
    cause: CapabilityBoundingSet drops CAP_DAC_READ_SEARCH with
    everything else, Raspberry Pi OS makes homes 0700, and can_up.sh
    lived three levels inside one. Bounded root could not traverse it.

    The script now installs to /usr/local/lib/frank, 0755 and
    root-owned the whole way. THIS CHANGE CARRIES NO HARDENING, so it
    can be confirmed on the Pi before anything is bounded.
    """

    def _unit(self):
        import pathlib
        return pathlib.Path(__file__).resolve().parents[2].joinpath(
            'scripts', 'frank-can.service').read_text()

    def _setup(self):
        import pathlib
        return pathlib.Path(__file__).resolve().parents[2].joinpath(
            'scripts', 'setup_pi.sh').read_text()

    def test_execstart_is_the_root_owned_copy(self):
        assert 'ExecStart=/usr/local/lib/frank/can_up.sh' in self._unit()
        assert 'ExecStart=__PROJECT_DIR__/scripts/can_up.sh' not in self._unit()

    def test_setup_installs_it_there_root_owned_and_world_traversable(self):
        s = self._setup()
        assert 'FRANK_LIBDIR=/usr/local/lib/frank' in s
        assert 'sudo install -d -m 0755 -o root -g root "$FRANK_LIBDIR"' in s
        assert '"$PROJECT_DIR/scripts/can_up.sh" "$FRANK_LIBDIR/can_up.sh"' in s
        # The FILE's mode and owner, not just its path. A first
        # version checked only the paths, and a mutation to
        # `install -m 0777` with no owner walked straight through -
        # which would put a root-executed script somewhere any user
        # could rewrite it. The point of moving it is that root owns
        # it; a world-writable copy is worse than where it started.
        assert 'sudo install -m 0755 -o root -g root' in s
        assert '-m 0777' not in s

    def test_it_is_installed_before_the_unit_that_runs_it(self):
        s = self._setup()
        assert s.index('FRANK_LIBDIR=/usr/local/lib/frank') < s.index(
            'install_unit "$PROJECT_DIR/scripts/frank-can.service"')

    def test_the_unit_is_only_installed_if_the_script_arrived(self):
        """FAIL CLOSED, and this is not theoretical: setup_pi.sh does
        NOT set -e. A failed install - sudo declined, read-only
        filesystem, anything - would otherwise fall straight through
        and write a unit whose ExecStart points at a file that is not
        there. Status 126 again, reached from the other direction,
        on the car's only CAN link.

        If the script is not there, the old unit is left exactly as
        it is and the link keeps working off the checkout copy."""
        s = self._setup()
        assert 'if sudo test -x "$FRANK_LIBDIR/can_up.sh"; then' in s
        guard = s.index('if sudo test -x "$FRANK_LIBDIR/can_up.sh"; then')
        unit = s.index('install_unit "$PROJECT_DIR/scripts/frank-can.service"')
        assert guard < unit, 'the unit install must sit inside the guard'
        assert unit < s.index('  WARNING: could not install can_up.sh')
        # and exactly once - not also unconditionally somewhere else
        assert s.count(
            'install_unit "$PROJECT_DIR/scripts/frank-can.service"') == 1

    def test_setup_aborts_on_a_failed_install(self):
        """The REAL protection, and the thing I got wrong first.

        I wrote the guard above believing setup_pi.sh had no set -e,
        having checked the first twenty lines when it is on line 21.
        It does: `set -euo pipefail`. A failed install therefore
        aborts the script before any unit is written, which is
        stronger than the guard.

        Asserting it here means the guard's justification can never
        drift from the truth again - if someone removes set -e, this
        fails and they find out the guard just became load-bearing."""
        s = self._setup()
        assert 'set -euo pipefail' in s
        assert s.index('set -euo pipefail') < s.index('FRANK_LIBDIR=')

    def test_the_comment_does_not_claim_otherwise(self):
        """A wrong reason in a comment outlives the code it
        justifies. The first version of this block asserted the
        script had no set -e, in the file, for the next reader."""
        s = self._setup()
        assert 'This script does not set -e' not in s

    def test_the_move_was_confirmed_before_anything_was_bounded(self):
        """The ordering that made this safe, recorded so it is not
        repeated backwards. The script move landed and ran on the
        owner's Pi - status 0/SUCCESS from the new path, can0 back up
        at 500000 - and only then did the capability set arrive."""
        u = _strip_comments(self._unit())
        assert 'ExecStart=/usr/local/lib/frank/can_up.sh' in u
        assert 'CapabilityBoundingSet=CAP_NET_ADMIN' in u
        # The filesystem half is still waiting its own turn.
        for directive in ("ProtectSystem=", "ProtectHome=", "PrivateTmp="):
            assert directive not in u
