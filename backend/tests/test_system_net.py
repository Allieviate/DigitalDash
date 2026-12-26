"""Parsing real nmcli and bluetoothctl output.

The parsers are separated from the subprocess calls precisely so they
can be tested here, where there is no NetworkManager, no BlueZ and no
radio. Every sample below is in the real output format of the tool it
claims to come from.

The theme throughout is the difference between "off" and "we could not
tell", which this project has had to relearn on the CAN side twice.
A parser that returns False on input it did not understand produces a
dash that confidently says Wi-Fi is off when the truth is that nobody
asked the question properly.
"""

import pytest

from system_net import (
    split_terse,
    parse_radio,
    parse_wifi_list,
    parse_bluetooth_show,
    parse_bluetooth_devices,
)


class TestSplitTerse:
    def test_plain_fields(self):
        assert split_terse("yes:HomeNet:72:WPA2") == ["yes", "HomeNet", "72", "WPA2"]

    def test_escaped_colon_inside_a_value(self):
        # An SSID is free-form text and may contain a colon. nmcli
        # escapes it; a naive split(':') silently shifts every field
        # after it, which is the dangerous kind of wrong.
        assert split_terse(r"yes:Cafe\:2:60:WPA2") == ["yes", "Cafe:2", "60", "WPA2"]

    def test_escaped_backslash(self):
        assert split_terse(r"yes:back\\slash:50:") == ["yes", "back\\slash", "50", ""]

    def test_empty_fields_are_kept(self):
        assert split_terse("yes::60:") == ["yes", "", "60", ""]

    def test_single_field(self):
        assert split_terse("enabled") == ["enabled"]


class TestParseRadio:
    def test_enabled(self):
        assert parse_radio("enabled\n") is True

    def test_disabled(self):
        assert parse_radio("disabled\n") is False

    @pytest.mark.parametrize("junk", ["", "   ", "unknown", "yes", "1", "missing"])
    def test_anything_unrecognised_is_none_not_false(self, junk):
        # Reporting the radio as off because the answer was not
        # understood is the same class of lie as a gauge showing a
        # default value.
        assert parse_radio(junk) is None

    def test_none_input(self):
        assert parse_radio(None) is None


class TestParseWifiList:
    SAMPLE = (
        "no:NeighbourNet:44:WPA2\n"
        "yes:HomeNet:72:WPA2\n"
        "no:OtherNet:31:WPA1 WPA2\n"
    )

    def test_finds_the_active_row(self):
        assert parse_wifi_list(self.SAMPLE) == {
            "ssid": "HomeNet", "signal": 72, "security": "WPA2",
        }

    def test_no_active_network_is_none(self):
        # Radio on, joined to nothing. A real answer, and different
        # from being unable to read at all.
        assert parse_wifi_list("no:A:44:WPA2\nno:B:31:WPA2\n") is None

    def test_none_input(self):
        assert parse_wifi_list(None) is None

    def test_empty_output(self):
        assert parse_wifi_list("") is None

    def test_ssid_containing_a_colon(self):
        got = parse_wifi_list(r"yes:Cafe\:2:60:WPA2" + "\n")
        assert got["ssid"] == "Cafe:2"
        assert got["signal"] == 60

    def test_hidden_network_has_no_ssid(self):
        assert parse_wifi_list("yes::88:WPA2\n")["ssid"] is None

    def test_unparseable_signal_is_none_not_zero(self):
        # Zero is a meaningful signal strength. Not knowing is not.
        assert parse_wifi_list("yes:HomeNet:--:WPA2\n")["signal"] is None

    def test_open_network_security_empty(self):
        assert parse_wifi_list("yes:FreeWifi:55:\n")["security"] is None

    def test_short_row_does_not_raise(self):
        assert parse_wifi_list("yes:HomeNet\n") == {
            "ssid": "HomeNet", "signal": None, "security": None,
        }

    def test_blank_lines_ignored(self):
        assert parse_wifi_list("\n\nyes:HomeNet:72:WPA2\n\n")["ssid"] == "HomeNet"


class TestParseBluetoothShow:
    SAMPLE = (
        "Controller B8:27:EB:00:11:22 (public)\n"
        "\tName: franpi\n"
        "\tAlias: FRANK\n"
        "\tPowered: yes\n"
        "\tDiscoverable: no\n"
        "\tPairable: yes\n"
    )

    def test_powered_and_discoverable(self):
        got = parse_bluetooth_show(self.SAMPLE)
        assert got["powered"] is True
        assert got["discoverable"] is False

    def test_name_taken_from_the_first_name_line(self):
        assert parse_bluetooth_show(self.SAMPLE)["name"] == "franpi"

    def test_powered_off(self):
        assert parse_bluetooth_show("\tPowered: no\n")["powered"] is False

    def test_absent_keys_stay_none(self):
        got = parse_bluetooth_show("Controller B8:27:EB:00:11:22 (public)\n")
        assert got["powered"] is None
        assert got["discoverable"] is None

    def test_none_input(self):
        assert parse_bluetooth_show(None)["powered"] is None

    def test_no_adapter_output(self):
        assert parse_bluetooth_show("No default controller available\n")["powered"] is None


class TestParseBluetoothDevices:
    def test_single_device(self):
        got = parse_bluetooth_devices("Device AA:BB:CC:DD:EE:FF Pixel 8\n")
        assert got == [{"address": "AA:BB:CC:DD:EE:FF", "name": "Pixel 8"}]

    def test_several(self):
        text = (
            "Device AA:BB:CC:DD:EE:FF Pixel 8\n"
            "Device 11:22:33:44:55:66 Car Speaker\n"
        )
        assert [d["name"] for d in parse_bluetooth_devices(text)] == ["Pixel 8", "Car Speaker"]

    def test_name_with_several_spaces_is_kept_whole(self):
        got = parse_bluetooth_devices("Device AA:BB:CC:DD:EE:FF My Very Long Name\n")
        assert got[0]["name"] == "My Very Long Name"

    def test_nameless_device(self):
        assert parse_bluetooth_devices("Device AA:BB:CC:DD:EE:FF\n")[0]["name"] is None

    def test_none_and_empty(self):
        assert parse_bluetooth_devices(None) == []
        assert parse_bluetooth_devices("") == []

    def test_non_device_lines_ignored(self):
        text = "Agent registered\nDevice AA:BB:CC:DD:EE:FF Pixel 8\n[bluetooth]# \n"
        assert len(parse_bluetooth_devices(text)) == 1
