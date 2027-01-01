"""The Reboot button, which until now did nothing.

`handleReboot` set a flag, cleared it three seconds later, and called
nothing at all. The Pi never restarted and the button looked like it
worked - a control claiming to act, which is the same class of
dishonesty as a gauge reading a default. The owner chose to make it
work rather than remove it.
"""

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

import system_power  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]


class TestParkedGate:
    def test_stopped_is_allowed(self):
        r = system_power.check_parked(0.0, True)
        assert r == {"ok": True, "reason": None, "needs_confirm": False}

    def test_creeping_is_still_stopped(self):
        """A strict == 0 would refuse on sensor noise while
        stationary, which reads to the driver as the button being
        broken again."""
        assert system_power.check_parked(0.4, True)["ok"] is True
        assert system_power.check_parked(0.99, True)["ok"] is True

    def test_moving_is_refused(self):
        r = system_power.check_parked(12.0, True)
        assert r["ok"] is False
        assert r["needs_confirm"] is False
        assert "12 mph" in r["reason"]

    def test_confirming_does_not_override_a_known_speed(self):
        """THE ONE THAT MATTERS. A driver tapping "yes I'm parked" at
        12 mph is still refused. The confirmation exists only for the
        case where the dash cannot tell - it is not a general
        override, and if it were, the gate would be decorative."""
        r = system_power.check_parked(12.0, True, confirmed=True)
        assert r["ok"] is False
        assert "12 mph" in r["reason"]

    def test_unknown_speed_asks_rather_than_deciding(self):
        """No ECU on a bench, or a KPro that dropped out mid-drive.

        Refusing would make the button dead where it most needs
        testing. Allowing would let an ABSENT SIGNAL ACT AS
        PERMISSION - a dropped CAN link silently unlocking a reboot
        at speed, which is the failure this project refuses
        everywhere else. So: neither."""
        r = system_power.check_parked(None, False)
        assert r["ok"] is False
        assert r["needs_confirm"] is True

    def test_a_stale_zero_is_unknown_not_parked(self):
        """0.0 from a source that died two minutes ago is not
        evidence the car is stopped. Freshness is part of the
        reading."""
        r = system_power.check_parked(0.0, False)
        assert r["ok"] is False
        assert r["needs_confirm"] is True

    def test_unknown_plus_confirmation_goes_ahead(self):
        r = system_power.check_parked(None, False, confirmed=True)
        assert r["ok"] is True
        assert r["needs_confirm"] is False


class TestRebootIsNarrowlyPermitted:
    def test_sudoers_grants_one_whole_command_line(self):
        """`systemctl` alone, or `systemctl *`, would hand over every
        unit on the machine. A complete line cannot be widened by
        argument."""
        s = ROOT.joinpath('scripts', 'setup_pi.sh').read_text()
        assert '/usr/bin/systemctl reboot' in s
        assert 'NOPASSWD: /usr/bin/systemctl\n' not in s
        assert '/usr/bin/systemctl *' not in s

    def test_it_is_still_validated_before_install(self):
        """A malformed file in /etc/sudoers.d locks sudo out of the
        whole machine, on a Pi that lives in a car."""
        s = ROOT.joinpath('scripts', 'setup_pi.sh').read_text()
        assert 'visudo -c -f "$SUDOERS_TMP"' in s

    def test_reboot_never_echoes_sudo_stderr(self):
        """stderr can carry the full command. Say which thing is
        missing instead."""
        src = ROOT.joinpath('backend', 'system_power.py').read_text()
        assert 'reason": stderr' not in src
        assert 'Not permitted - reboot rule not installed' in src

    def test_reboot_does_not_recheck_its_own_permission(self):
        """The caller applies the gates. A function that re-derives
        its own permission is a second place for the rule to drift
        out of step with the first."""
        src = ROOT.joinpath('backend', 'system_power.py').read_text()
        body = src[src.index('def reboot()'):]
        assert 'check_parked' not in body


class TestTheEndpointDecidesForItself:
    def _server(self):
        return ROOT.joinpath('backend', 'server.py').read_text()

    def test_it_is_loopback_only(self):
        s = self._server()
        at = s.index('async def post_system_reboot')
        assert 'require_loopback(request)' in s[at:at + 1800]

    def test_speed_comes_from_the_snapshot_not_the_caller(self):
        """A parked check the client supplies is not a check: the page
        asking to reboot would be the page asserting it is safe to."""
        s = self._server()
        at = s.index('async def post_system_reboot')
        body = s[at:at + 2400]
        assert 'snapshot.get()' in body
        assert 'snapshot.is_fresh' in body
        # The model's FIELDS, not its source text. A first version
        # searched the source and matched the phrase "non-zero speed
        # is" in the comment explaining the rule - the tenth time
        # today an assertion has matched its own prose.
        import re
        decl = re.search(r'class RebootIn\(BaseModel\):(.*?)\n\n',
                         s, re.S).group(1)
        fields = re.findall(r'^\s{4}(\w+)\s*:', decl, re.M)
        assert fields == ['confirmed'], fields

    def test_it_reads_the_snapshot_the_way_everything_else_does(self):
        """A first version invented `signal_source.snapshot().signals`.
        There is no such attribute, so getattr would have returned its
        default forever and speed would have read UNKNOWN on every
        call - the gate asking for confirmation every time and never
        once checking the speed, while looking like it worked."""
        from sources import SignalSnapshot
        sn = SignalSnapshot()
        assert callable(getattr(sn, 'get', None))
        assert isinstance(SignalSnapshot.is_fresh, property)
        assert not hasattr(sn, 'signals')
        # Check the CODE, not the comment that explains the mistake.
        src = self._server()
        live = "\n".join(
            l for l in src.split("\n") if not l.lstrip().startswith('#')
        )
        assert 'signal_source.snapshot()' not in live
        assert '.signals' not in live
