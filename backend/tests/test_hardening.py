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

    def test_the_filesystem_half_landed_after_the_capability_half(self):
        """This test used to assert the opposite, and flipping it is
        the point: it held the filesystem set out until the capability
        set had been seen working on the owner's Pi, which it has.

        What makes these seven safe is what can_up.sh touches - it
        reads /sys/class/net/<iface> and calls `ip link set`, which
        configures bitrate and restart-ms over netlink rather than
        sysfs. It creates no files and uses no temporary space, so
        every directive here read-only-s or empties something the
        script never writes.

        Worth being exact about the evidence, because it is weaker
        than it looks: #187 removed these and the unit failed
        identically, which proves they did not cause the status-126
        failure. It does not prove they work. The traversal problem
        masked everything downstream, so this unit has never once been
        observed running with them. Exonerated, not verified - hence
        its own change and its own restart on the Pi."""
        u = _strip_comments(self.unit())
        for directive in ("ProtectSystem=strict", "ProtectHome=read-only",
                          "PrivateTmp=yes", "ProtectKernelTunables=yes",
                          "ProtectControlGroups=yes", "RestrictSUIDSGID=yes",
                          "RestrictRealtime=yes"):
            assert directive in u, f"{directive} went missing"

    def test_the_three_that_would_break_it_are_still_held_back(self):
        """Not an oversight, and not a set to 'complete' later by
        someone tidying units in bulk.

        ProtectKernelModules= is redundant: CapabilityBoundingSet=
        CAP_NET_ADMIN has already dropped CAP_SYS_MODULE, so this
        process cannot load a module whatever the directive says. It
        was in the #186 set, which is the only argument for it.
        Against it: iproute2 can trigger a module autoload for a link
        type, and this is the unit that has taken the car's only CAN
        link down twice. A second mechanism enforcing what the first
        already enforces buys nothing and adds a failure surface.

        RestrictAddressFamilies= breaks `ip` outright unless it
        includes AF_NETLINK, which is how it reaches the kernel.
        frank-fault-screen.service sets AF_UNIX alone, and copying
        that line here would look tidy and kill the bus.

        SystemCallFilter= is the same class with a wider radius."""
        u = _strip_comments(self.unit())
        for directive in ("ProtectKernelModules=", "RestrictAddressFamilies=",
                          "SystemCallFilter="):
            assert directive not in u, (
                f"{directive} landed on frank-can. Two of the three break "
                "`ip` or risk it, and the third is already enforced by the "
                "capability set. Each needs its own change and its own "
                "restart on the Pi."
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
        at 500000 - and only then did the capability set arrive.

        Three changes, in this order, each confirmed on the Pi before
        the next: the script moved to where bounded root can reach it,
        then the capability set, then the filesystem set. #186 did all
        three at once and its failure could not be localised."""
        u = _strip_comments(self._unit())
        assert 'ExecStart=/usr/local/lib/frank/can_up.sh' in u
        assert 'CapabilityBoundingSet=CAP_NET_ADMIN' in u
        assert '__PROJECT_DIR__/scripts/can_up.sh' not in u


class TestBluetoothIsNotPairableUntilAsked:
    """BlueZ leaves the adapter Pairable at boot and PairableTimeout
    at 0 - which the upstream config documents as "0 = disable timer,
    i.e. stay pairable forever". A car's computer willing to pair,
    indefinitely, with nobody present.

    The owner's concern, in his words: "you can still pick up quite a
    bit of information through just basically connecting to the Pi ...
    someone's able to get that information by connecting via Bluetooth
    spoofing."
    """

    def _script(self):
        import pathlib
        return pathlib.Path(__file__).resolve().parents[2].joinpath(
            'scripts', 'frank-bt-lockdown.sh').read_text()

    def _unit(self):
        import pathlib
        return pathlib.Path(__file__).resolve().parents[2].joinpath(
            'scripts', 'frank-bt-lockdown.service').read_text()

    def _setup(self):
        import pathlib
        return pathlib.Path(__file__).resolve().parents[2].joinpath(
            'scripts', 'setup_pi.sh').read_text()

    def test_it_turns_both_off_at_boot(self):
        """Asserted on the COMMAND, not the phrase.

        A first version checked for 'pairable off' anywhere in the
        file. The script explains itself at length and echoes a
        summary line, so both phrases appear three times over - and
        flipping the real command to `pairable on` passed. The same
        happened to 'discoverable off' and to PairableTimeout below:
        three mutations through three assertions in one run, all the
        same cause.

        _strip_comments exists in this file for exactly this, with a
        docstring describing this failure. I did not use it."""
        code = _strip_comments(self._script())
        assert '"$BTCTL" pairable off' in code
        assert '"$BTCTL" discoverable off' in code
        assert 'pairable on' not in code
        assert 'discoverable on' not in code

    def test_it_is_a_script_because_pairable_is_not_a_config_key(self):
        """THE THING THAT WAS ALMOST SHIPPED.

        This was first written as a drop-in at
        /etc/bluetooth/main.conf.d/ setting `Pairable = false`. Both
        halves were wrong:

          1. main.conf.d is not supported by BlueZ. It was proposed
             and explicitly rejected - upstream's position is that
             /etc belongs to the admin and a package upgrade
             overwriting main.conf is the packager's bug. A file
             there is ignored.

          2. There is no `Pairable` key in main.conf. Pairable and
             Discoverable are runtime properties on
             org.bluez.Adapter1, set over D-Bus. Only the TIMEOUTS
             are configuration.

        Ignored twice over, while looking exactly like a fix. The
        reasoning is kept in the file so nobody re-derives the same
        wrong answer."""
        s = self._script()
        assert 'main.conf.d' in s, 'the rejected approach must stay documented'
        assert 'org.bluez.Adapter1' in s
        setup = self._setup()
        # Assert on what setup DOES, not on which words it contains.
        # A first version forbade the string 'main.conf.d' anywhere in
        # setup_pi.sh - but the comment explaining why that directory
        # is wrong has to name it, so the test failed on the very
        # documentation it was meant to protect. Ninth time tonight
        # that an assertion has matched its own explanatory prose.
        import re
        writes = re.findall(r'^(?!\s*#).*main\.conf\.d.*$', setup, re.M)
        assert writes == [], f'setup writes to main.conf.d: {writes}'
        keys = re.findall(r'^(?!\s*#).*Pairable\s*=\s*false.*$', setup, re.M)
        assert keys == [], f'setup sets a nonexistent Pairable key: {keys}'

    def test_the_unit_is_not_root(self):
        """Changing an adapter property is what the bluetooth group
        and the existing polkit rule are for. The whole pairing path
        is built to need no sudo, with tests asserting it appears
        nowhere in it - a root unit here would undo that on the way
        to making things safer."""
        u = self._unit()
        assert 'User=__USER__' in u
        assert 'Group=bluetooth' in u
        assert 'User=root' not in u

    def test_the_unit_holds_no_capabilities_at_all(self):
        """Unlike frank-can, this genuinely needs none - so it gets
        none, rather than a bounded set."""
        u = self._unit()
        assert 'CapabilityBoundingSet=' in u
        assert 'CapabilityBoundingSet=CAP' not in u
        assert 'NoNewPrivileges=yes' in u

    def test_it_waits_for_bluetoothd_not_just_the_target(self):
        """Setting an adapter property needs bluetoothd answering on
        D-Bus. bluetooth.target is reached before the adapter is
        necessarily ready."""
        u = self._unit()
        assert 'After=bluetooth.service' in u
        assert 'Requires=bluetooth.service' in u

    def test_setup_installs_the_script_before_the_unit(self):
        s = self._setup()
        assert s.index('frank-bt-lockdown.sh" "$FRANK_LIBDIR') < s.index(
            'install_unit "$PROJECT_DIR/scripts/frank-bt-lockdown.service"')

    def test_setup_bounds_the_pairable_window(self):
        """PairableTimeout IS a real config key, and the one genuine
        piece of configuration here. It bounds any window that does
        get opened, so one opened once does not stay open until the
        next reboot."""
        code = _strip_comments(self._setup())
        # The sed expressions that do the work, not the echo lines
        # that report it - those carry the same text and let a
        # mutation to 0 pass.
        assert "s/^[[:space:]]*PairableTimeout[[:space:]]*=.*/PairableTimeout = 180/" in code
        assert "s/^[[:space:]]*#[[:space:]]*PairableTimeout[[:space:]]*=.*/PairableTimeout = 180/" in code
        assert 'PairableTimeout = 0' not in code
        assert 'BT_CONF=/etc/bluetooth/main.conf' in code

    def test_setup_leaves_alwayspairable_alone(self):
        """Its default is already false - "always allow pairing even
        if there are no agent registered" - so the job is leaving it
        alone, not setting it. Writing it at all invites someone to
        flip it later."""
        s = self._setup()
        assert 'AlwaysPairable = true' not in s
        assert "AlwaysPairable is deliberately NOT set" in s

    def test_paired_phones_keep_working(self):
        """Stated in the script, because it is the first question
        anyone will have. Pairable off does not disconnect or
        unpair anything - paired devices keep working across
        reboots, which is the entire point of pairing."""
        s = self._script()
        assert 'already-paired' in s


class TestBootSplashMatchesTheRealPanel:
    """The splash script configured 1920x1200. The panel is 1920x720.

    It had never been run on this Pi - setup_pi.sh lists it as a
    by-hand step - so nothing was broken. Running it as it stood
    would have set an output mode the panel cannot display.

    The layouts knew the real number all along: Neoclassical draws
    into viewBox="0 0 1920 720" and calls it "the panel's visible
    glass". The splash script was the single place that disagreed,
    and nothing compared the two.
    """

    def _splash(self):
        import pathlib
        return pathlib.Path(__file__).resolve().parents[2].joinpath(
            'scripts', 'setup_boot_splash.sh').read_text()

    def _active(self):
        return "\n".join(
            l for l in self._splash().split("\n")
            if not l.lstrip().startswith('#')
        )

    def test_no_active_line_sets_1200(self):
        """Checked on the CODE. The comments explaining the mistake
        have to name the old value, and an assertion over the whole
        file fails on its own documentation - the eleventh time that
        has happened today."""
        assert '1200' not in self._active()

    def test_the_mode_is_the_panel(self):
        assert '1920x720@60D' in self._active()

    def test_only_one_place_names_a_resolution(self):
        """Two places naming it is how they came to disagree. The
        legacy framebuffer/hdmi keys are gone - the Pi 5 runs KMS and
        ignores them, so they were setting the wrong size AND doing
        nothing, which is why the wrongness never surfaced as a
        symptom."""
        import re
        a = self._active()
        found = set(re.findall(r'1920x\d+', a))
        # Every mention agrees, rather than there being exactly one:
        # the echo that reports the mode legitimately repeats it, and
        # an echo is output, not configuration.
        assert found == {'1920x720'}, found
        for legacy in ('framebuffer_width', 'framebuffer_height',
                       'hdmi_group', 'hdmi_mode'):
            assert legacy not in a, legacy

    def test_it_still_kills_the_firmware_rainbow(self):
        """disable_splash is the one config key the Pi 5 honours, and
        the earliest thing on the screen."""
        assert 'disable_splash' in self._active()

    def test_boot_text_is_silenced_past_quiet(self):
        """`quiet` alone leaves level<4 through, which is where the
        remaining boot text came from."""
        # Asserted on the line that ADDS the parameters, not anywhere
        # in the file. The sed that strips stale values names every
        # one of them too, so deleting a parameter from the add line
        # still matched - a mutation removing logo.nologo passed.
        import re
        a = self._active()
        add = [l for l in a.split('\n')
               if "sed -i 's/$/" in l and 'CMDLINE_FILE' in l]
        assert len(add) == 1, add
        for param in ('logo.nologo', 'loglevel=0',
                      'vt.global_cursor_default=0', 'console=tty3',
                      'quiet', 'splash'):
            assert param in add[0], param

    def test_shutdown_text_is_handled_two_ways(self):
        """The owner's actual question: "I can see the terminal of
        stop session 4 scope ... a normal dash doesn't show all
        that."

        Plymouth's shutdown units put the splash back up on the way
        down. They usually come enabled with the package, but this Pi
        runs Raspberry Pi OS Lite, which is where "usually" stops
        being true - so they are enabled explicitly rather than
        assumed. console=tty3 is the belt to that braces."""
        a = self._active()
        assert 'plymouth-reboot.service' in a
        assert 'plymouth-poweroff.service' in a
        assert 'console=tty3' in a

    def test_a_failed_unit_does_not_abort_the_splash(self):
        """A dash that boots silently and chatters on the way down is
        still better than no splash at all."""
        a = self._active()
        assert 'Could not enable $unit' in a


class TestBluetoothAudioSink:
    """The dash advertised no Audio Sink, so a phone had nothing to
    connect to.

    `bluetoothctl show | grep -i uuid` on the owner's Pi returned only
    Generic Attribute/Access, SIM Access, PnP Information, A/V Remote
    Control (both roles) and Device Information. No Audio Sink
    (0000110b), no Handsfree Unit, no Headset.

    Meanwhile the phone advertised Audio Source, Handsfree Audio
    Gateway and A/V Remote Control Target - every one a role the PHONE
    plays. It was looking for a speaker. The Pi was not one, so the
    phone's connect button did nothing at all rather than failing, and
    the Pi could still connect outward because that direction only
    needs the phone's services.

    It also explains bt_media.py finding no player: MediaPlayer1 only
    exists once something connects over A2DP, and nothing could. The
    parsing was never the problem.
    """

    def _script(self):
        import pathlib
        return pathlib.Path(__file__).resolve().parents[2].joinpath(
            'scripts', 'setup_bt_audio.sh').read_text()

    def _active(self):
        return "\n".join(
            l for l in self._script().split("\n")
            if not l.lstrip().startswith('#')
        )

    def test_it_installs_the_package_that_exists(self):
        """bluez-alsa-utils, Debian's name, present in Bookworm which
        Pi OS is based on. Verified against the package index rather
        than recalled - a setup script that apt-installs a name that
        does not exist fails at the first step."""
        assert 'apt install -y bluez-alsa-utils' in self._active()

    def test_the_profile_is_sink_not_source(self):
        """a2dp-sink is what makes the adapter advertise Audio Sink.
        A source does the opposite of what is wanted and leaves the
        phone with nothing to stream to - the exact bug being fixed."""
        a = self._active()
        assert 'bluealsa -p a2dp-sink' in a
        assert 'a2dp-source' not in a

    def test_the_profile_is_set_in_a_drop_in(self):
        """Not by editing the packaged unit, so an upgrade cannot
        revert it. ExecStart= is cleared first, because systemd
        appends rather than replaces otherwise and the daemon would
        be started twice."""
        a = self._active()
        assert '.d/10-frank-sink.conf' in a
        assert 'ExecStart=\nExecStart=/usr/bin/bluealsa -p a2dp-sink' in a

    def test_it_finds_the_unit_rather_than_assuming_its_name(self):
        """Debian calls it bluez-alsa.service; upstream calls it
        bluealsa.service. A drop-in for a unit that does not exist is
        SILENTLY IGNORED - which is the same class of failure as the
        main.conf.d drop-in earlier today, and as the bug this whole
        script fixes."""
        a = self._active()
        assert 'for candidate in bluez-alsa.service bluealsa.service' in a
        assert 'no service unit found' in self._script()

    def test_the_output_device_is_detected(self):
        """Not hardcoded. The Pi 5 exposes vc4hdmi0 and vc4hdmi1 and
        which one carries the panel depends on the port. Writing
        hw:0,0 and hoping is how audio plays into nothing."""
        a = self._active()
        assert 'aplay -L' in a
        assert 'vc4hdmi' in a
        assert 'hw:0,0' not in a

    def test_it_says_so_when_there_is_no_output(self):
        """Rather than installing a sink that silently discards. A2DP
        is exclusive - the phone stops playing locally the moment it
        connects - so a sink with nowhere to route is silence, not
        'metadata only'."""
        s = self._script()
        assert 'No HDMI audio device found' in s
        assert 'Metadata will work. Audio will not' in s

    def test_routing_runs_unprivileged(self):
        """Moving audio to a sound card needs the audio group and
        nothing else."""
        a = self._active()
        assert 'bluealsa-aplay --pcm=$HDMI_DEV' in a
        assert 'SupplementaryGroups=audio' in a
        assert 'CapabilityBoundingSet=' in a
        assert 'User=root' not in a

    def test_it_tells_the_owner_audio_leaves_the_phone(self):
        """The thing most likely to be surprising, stated up front."""
        assert 'A2DP is exclusive' in self._script()


def _unit_sections(text):
    """Parse a unit file into {section: [key=value, ...]}, comments gone.

    A substring search cannot tell [Unit] from [Service], and that
    distinction is the whole bug this guards. It is also the reason a
    bare section header left behind by a bad edit has to be visible
    here rather than inferred - so unknown/None sections are kept, not
    skipped.
    """
    out, section = {}, None
    for raw in text.split("\n"):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        header = re.fullmatch(r"\[([A-Za-z]+)\]", line)
        if header:
            section = header.group(1)
            out.setdefault(section, [])
            continue
        out.setdefault(section, []).append(line)
    return out


def _unit_section_order(text):
    """The section headers in the order they appear, duplicates kept.

    Separate from _unit_sections on purpose. That one is a dict, so a
    second [Service] header collapses into the existing key and
    becomes invisible - which is how the first version of the
    stray-header test below passed against a file containing exactly
    the corruption it was written to catch. systemd merges duplicate
    sections rather than erroring, so the damage is silent there too:
    directives after a stray header land in the wrong section and are
    ignored with a log line nobody reads.
    """
    return re.findall(
        r"^\[([A-Za-z]+)\]$",
        _strip_comments(text),
        flags=re.MULTILINE,
    )


class TestFaultScreen:
    """A black screen is the furniture version of a gauge reading a
    default: it asserts nothing and could mean anything.

    frank-kiosk already retried - Restart=on-failure, five times over
    sixty seconds. What had nothing behind it was the fifth failure.
    systemd marks the unit failed, stops trying, and with console=tty3
    hiding the boot log the panel shows nothing whatsoever, identical
    to a dead backlight or an unplugged HDMI.

    The owner's reference was the PlayStation 2's unreadable-disc
    screen: same frame the console always drew, different words, so a
    scratched disc did not look like a broken machine.

    The script and unit for this arrived in the repo inside PR #295 -
    a Bluetooth commit - by accident, and for several hours were
    tracked, pushed, and completely inert: nothing installed them and
    nothing triggered them. A feature that exists in the tree and does
    nothing is worse than an absent one, because a diff says it
    shipped. These tests pin all three joints.
    """

    def _kiosk(self):
        return (REPO / "scripts" / "frank-kiosk.service").read_text()

    def _unit(self):
        return (REPO / "scripts" / "frank-fault-screen.service").read_text()

    def _script(self):
        return (REPO / "scripts" / "frank-fault-screen.sh").read_text()

    def _setup(self):
        return (REPO / "scripts" / "setup_pi.sh").read_text()

    def test_the_kiosk_triggers_it_from_the_unit_section(self):
        """OnFailure= is a [Unit] directive. In [Service] systemd logs
        an unknown-key warning and carries on, so the fault screen
        would never fire and nothing would say why.

        Section-parsed, not searched: 'OnFailure=' appears in this
        file's own prose twice, and a substring assertion would pass
        against the comment explaining the directive while the
        directive itself sat in the wrong section."""
        sections = _unit_sections(self._kiosk())
        assert "OnFailure=frank-fault-screen.service" in sections["Unit"]
        assert not any(
            k.startswith("OnFailure=") for k in sections.get("Service", [])
        )

    def test_the_kiosk_unit_has_three_sections_in_order(self):
        """The specific corruption this file has already suffered once.

        An edit anchored on the first literal '[Service]' in the text -
        which is inside a comment, not the real header - cut that
        comment in half and left a bare [Service] line that systemd
        would have read as a section, moving everything below it into
        the wrong place. It was reverted before shipping. This is the
        assertion that makes it impossible to ship next time.

        Ordered headers with duplicates kept, plus the two directives
        that moved. The first version of this test compared dict keys,
        which collapse a second [Service] into the first - so it
        passed against a file carrying exactly the corruption it was
        written to catch. Both halves matter: the header list catches
        the stray section, the StartLimit checks catch what it did."""
        assert _unit_section_order(self._kiosk()) == ["Unit", "Service", "Install"]
        unit = _unit_sections(self._kiosk())["Unit"]
        assert "StartLimitBurst=5" in unit
        assert "StartLimitIntervalSec=60" in unit

    def test_it_keeps_trying_before_it_gives_up(self):
        """The owner asked whether it could keep trying. It does -
        OnFailure= only fires once the start limit is exhausted.

        Which means the retry settings are load-bearing for the fault
        screen, not just for the kiosk, and they have to be mutually
        reachable. RestartSec spaced wider than the burst fits inside
        StartLimitIntervalSec would mean the limit is never hit, the
        unit never enters failed, and the fault screen never appears -
        while every individual setting still looked correct. Computed
        from the parsed values, not restated."""
        service = _unit_sections(self._kiosk())["Service"]
        unit = _unit_sections(self._kiosk())["Unit"]
        assert "Restart=on-failure" in service

        def value(keys, name):
            for k in keys:
                if k.startswith(name + "="):
                    return int(k.split("=", 1)[1])
            raise AssertionError(f"{name} is not set")

        restart_sec = value(service, "RestartSec")
        burst = value(unit, "StartLimitBurst")
        interval = value(unit, "StartLimitIntervalSec")
        assert (burst - 1) * restart_sec < interval

    def test_setup_installs_the_script_and_the_unit(self):
        """Both joints. The unit names an absolute path in
        FRANK_LIBDIR, so a unit installed without the script is a
        fault screen that fails to start when the dash fails to
        start."""
        setup = _strip_comments(self._setup())
        assert '"$FRANK_LIBDIR/frank-fault-screen.sh"' in setup
        assert (
            "install_unit \"$PROJECT_DIR/scripts/frank-fault-screen.service\" "
            "frank-fault-screen.service" in setup
        )

    def test_setup_does_not_enable_it(self):
        """Two halves of one rule, which is why they are one test.

        This unit is triggered by OnFailure=, never wanted by a
        target. Enabling it would need an [Install] section, and an
        [Install] section would run the fault screen on every clean
        boot - the dash announcing it had not started, while
        starting."""
        assert "systemctl enable frank-fault-screen" not in _strip_comments(self._setup())
        assert "Install" not in _unit_sections(self._unit())

    def test_the_fault_unit_is_not_ordered_after_the_kiosk(self):
        """After=frank-kiosk would make this run on every successful
        boot too. It is triggered by that unit failing, not ordered
        against it - a distinction that reads as a detail and is the
        difference between a fault screen and a permanent one."""
        keys = _unit_sections(self._unit())["Unit"]
        assert not any("frank-kiosk" in k for k in keys)

    def test_it_does_not_claim_to_draw_a_logo_it_cannot(self):
        """The owner wants the logo with a fault state on it. This is
        not that, and must not pretend to be.

        The removed branch called fbi and fell back to text, and could
        not have worked: a backgrounded renderer under Type=oneshot is
        killed when the main process exits, fbi needs the video group
        which this unit does not grant, nothing installs fbi or the
        png, and it ran `fbi &` then `exit 0` unconditionally so any
        of those failures skipped the text and reported success.
        Silent, green, and blank - on the one screen whose entire job
        is to not be blank.

        Comments stripped: the reasoning above lives in that file and
        names fbi six times."""
        code = _strip_comments(self._script())
        assert "fbi" not in code
        assert "fault.png" not in code

    def test_it_takes_a_console_instead_of_writing_under_a_compositor(self):
        """The fault this replaced, which only hardware could find.

        The unit ran as the dash user in the tty group and wrote to
        /dev/tty1. Every layer reported success - the kiosk gave up
        after five tries, OnFailure fired, the script ran, the write
        succeeded, systemd logged status=0/SUCCESS - and the panel
        stayed black for an hour.

        frank-kiosk only Wants= frank-display, so when the kiosk dies
        the Wayland compositor is still running and still holding the
        display. No permission on /dev/tty1 helps when something else
        owns the screen. Taking a FREE console and switching to it
        needs CAP_SYS_TTY_CONFIG, confirmed on the owner's panel with
        openvt before any of this was written.

        Root rather than user+ambient because the VTs are root:tty
        0620 - the tty group grants write only, and opening a console
        needs read too, so an unprivileged process would additionally
        need CAP_DAC_OVERRIDE. One narrow capability beats two, one of
        which is broad."""
        service = _unit_sections(self._unit())["Service"]
        assert "User=root" in service
        assert "CapabilityBoundingSet=CAP_SYS_TTY_CONFIG" in service
        assert "NoNewPrivileges=yes" in service
        # The old mechanism is gone, not merely supplemented: if both
        # were present it would look like it still wrote to tty1.
        assert not any(k.startswith("SupplementaryGroups=") for k in service)
        code = _strip_comments(self._script())
        # The BINARY and the INVOCATION, not the word.
        #
        # The first version of this asserted `"openvt" in code`, and a
        # break-test that deleted the real path left it green: the
        # variable name OPENVT and the string "openvt not found" both
        # still matched. An assertion satisfied by an error message
        # about a thing, rather than by the thing.
        assert "/usr/bin/openvt" in code
        assert '"$OPENVT" -s -w --' in code

    def test_the_message_persists_instead_of_flashing_past(self):
        """Type=simple, not oneshot.

        The script blocks while the message is on the panel, so
        `active` means "the fault screen is showing". A oneshot that
        printed and exited would have its console deallocated and
        switched away from the instant it returned - the same
        cgroup-kill that silently defeated the fbi branch."""
        service = _unit_sections(self._unit())["Service"]
        assert "Type=simple" in service
        assert "Type=oneshot" not in service
        code = _strip_comments(self._script())
        assert "sleep infinity" in code

    def test_it_says_why_when_it_cannot_draw(self):
        """The previous version ended:

            } > "$TTY" 2>/dev/null || true
            exit 0

        which discarded every possible failure and exited 0
        regardless. That is how a blank panel reported
        status=0/SUCCESS for an hour while three separate theories
        were tested against it. For the one unit whose entire job is
        to say that something broke, reporting success
        unconditionally is exactly backwards.

        It still exits 0 - a failure handler that itself enters
        `failed` helps nobody - but the reason goes to stderr, which
        systemd puts in the journal where `systemctl status` shows it.

        Comments stripped: the note explaining this QUOTES the old
        line, so an unstripped `not in` would match the explanation
        and fail."""
        code = _strip_comments(self._script())
        assert "2>/dev/null || true" not in code
        assert ">&2" in code
        assert "frank-fault-screen:" in code

    def test_it_gives_the_display_back_when_it_stops(self):
        """Found on the hardware, immediately after the fault screen
        finally worked.

        `openvt -s` switches the panel to the new console and does NOT
        switch back when its command ends. So after stopping the fault
        screen and restarting the kiosk, frank-kiosk was
        active(running) with chromium as its main process and the
        panel still showed nothing - the display was parked on the
        console this unit had taken. `chvt 1` brought the dash
        straight back.

        Taking the screen while the dash is dead is the point. Keeping
        it after the dash recovers is a second failure wearing the
        first one's coat.

        The console number is read from a file ExecStart writes, not
        hardcoded: which console the compositor holds is not ours to
        assume. tty1 is only the fallback.

        Comments stripped - the notes explaining all of this name both
        chvt and fgconsole."""
        service = _unit_sections(self._unit())["Service"]
        stop = [k for k in service if k.startswith("ExecStopPost=")]
        assert stop, "nothing switches the console back"
        assert any("chvt" in k for k in stop)
        assert any(k.startswith("ExecStopPost=-") for k in stop), (
            "the switch-back must not be able to put the failure handler "
            "itself into `failed`"
        )
        code = _strip_comments(self._script())
        assert "fgconsole" in code
        assert "/run/frank-fault-screen.prev-vt" in code
        assert any("/run/frank-fault-screen.prev-vt" in k for k in stop)

    def test_it_is_not_sandboxed_out_of_the_thing_it_needs(self):
        """Not ProtectSystem=strict: it needs /dev, which strict makes
        read-only on some systemd versions. Deliberate, and asserted
        so it is not 'tidied' in by someone hardening units in bulk -
        which would turn the fault screen off silently, the one
        failure mode this unit must never have."""
        service = _unit_sections(self._unit())["Service"]
        assert "ProtectSystem=strict" not in service

    def test_the_message_separates_the_dash_from_the_car(self):
        """The user-visible string, which is the deliverable here.

        A driver who sees a dead cluster does not know whether the car
        is hurt. Saying which half is broken is the entire point of
        showing anything at all."""
        code = _strip_comments(self._script())
        assert "This is the display, not the engine" in code
        assert "THE DASH DID NOT START" in code
