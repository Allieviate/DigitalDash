#!/usr/bin/env python3
"""Put FRANK's badge on OpenAuto's waiting screen, and take the rest off.

The screen you see between plugging in a phone and Android Auto
connecting is autoapp/UI/mainwindow.ui - 256 lines of Qt Designer XML
with every piece of text in a <string> element. So this is editable
without touching a line of C++.

What comes off, and why:

  the distraction warning      a wall of red text aimed at someone
                               meeting an uncertified head unit for
                               the first time, on a dash owned by the
                               person who built it

  the "not certified" notice   same

  the two warning triangles    nothing left for them to mark

  the upstream github link     not useful at the wheel

  the 12V power supply advert  someone else's shop, in your car

What stays: the four buttons, and the line crediting Android Auto to
Google. That one is an attribution rather than a safety nag, it costs
one line, and stripping a trademark notice is the only edit here with
a real edge to it.

Matching is on plain text through ElementTree rather than on the
escaped HTML in the raw file, because the raw strings are full of
&lt;span style=&quot;...&quot;&gt; and matching those by hand is how
you end up with a patch that silently stops applying.

Idempotent: run it again after a git pull in the openauto tree.
"""

import re
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

BADGE = "frank_badge.png"

# Matched against the plain text inside each <string>, lowercased.
REMOVE_IF_CONTAINS = [
    "distraction may cause accidents",
    "not certified by google inc",
    "github.com/f1xpl/openauto",
    "12v power supply",
]

# Images referenced by <string> that should go with them.
REMOVE_IMAGES = ["ico_warning.png"]

# And the same widgets by name.
#
# Name matching is what makes this recoverable. An earlier version of
# this script emptied these labels instead of removing them, which
# left a tree where the text no longer matches anything in the two
# lists above - so a content-only patcher would walk straight past
# them and leave the screen broken. There is no backup of
# mainwindow.ui to fall back on, and these names are stable upstream
# identifiers, so matching on them repairs a tree the old version
# already touched.
REMOVE_NAMES = {
    "labelDistractionWarning",
    "labelDistractionWarningIcon",
    "labelCertificationWarning",
    "labelCertificationWarningIcon",
    "labelProjectHomePage",
    "label_2",                      # the 12V power supply advert
}

# Short on purpose. A QLabel holding rich text does not word-wrap by
# default, it clips - which is why upstream's own screen reads
# "Waiting for devic" with the e missing. The heading label is 281px
# and 22pt bold eats that fast, so the long sentence goes in the
# subtitle where there is room.
HEADING = ('<html><head/><body><p><span style=" font-size:22pt;'
           ' font-weight:600; color:#e8e8ec;">FRANK'
           '</span></p></body></html>')
SUBTITLE = ('<html><head/><body><p><span style=" color:#8e8e9c;">'
            'Plug in to start Android Auto</span></p></body></html>')

# Taking the two warning blocks out leaves the middle of an 800x480
# window empty and everything else huddled along the top edge. The
# badge and its text move down into the space instead. Buttons stay
# where they are, in the column from x=630.
GEOMETRY = {
    "label":                 (205, 180, 101, 101),   # the badge
    "labelWaitingForDevice": (320, 196,  220,  45),
    "labelPluginDeviceText": (320, 240,  300,  31),
}


def plain(html: str) -> str:
    """The visible text of a Qt rich-text string."""
    return re.sub(r"<[^>]+>", " ", html or "").lower()


def move_widgets(root) -> bool:
    """Recentre what is left after the warnings come out."""
    changed = False
    for w in root.iter("widget"):
        want = GEOMETRY.get(w.get("name"))
        if not want:
            continue
        rect = w.find("./property[@name='geometry']/rect")
        if rect is None:
            continue
        for tag, value in zip(("x", "y", "width", "height"), want):
            node = rect.find(tag)
            if node is not None and node.text != str(value):
                node.text = str(value)
                changed = True
    return changed


def _should_remove(widget) -> bool:
    """Is this one of the widgets whose whole job was the warnings?"""
    if widget.get("name") in REMOVE_NAMES:
        return True
    node = widget.find("./property[@name='text']/string")
    if node is None:
        return False
    text = node.text or ""
    flat = plain(text)
    return (any(img in text for img in REMOVE_IMAGES)
            or any(m in flat for m in REMOVE_IF_CONTAINS))


def patch_ui(path: Path) -> bool:
    tree = ET.parse(path)
    root = tree.getroot()
    changed = False

    # Delete the warning widgets outright rather than emptying them.
    #
    # Emptying the text leaves the widget there - and the window
    # carries
    #
    #   background-color: rgb(46, 52, 54);
    #
    # which a Qt style sheet cascades to every child. So an "empty"
    # QLabel is an opaque rectangle, and these two are big:
    #
    #   labelDistractionWarning     y 130-231, x  80-611
    #   labelCertificationWarning   y 240-361, x  80-611
    #
    # Document order is z-order, and both are declared after the badge
    # and its text, so they paint on top of them. The first attempt at
    # this screen showed a bare 9px sliver of badge - which is exactly
    # the gap between y=231 and y=240 - and no text at all. Nothing
    # was wrong with the artwork; it was behind two blank labels.
    for parent in root.iter():
        for widget in list(parent.findall("widget")):
            if _should_remove(widget):
                parent.remove(widget)
                changed = True

    for node in root.iter("string"):
        text = node.text or ""
        flat = plain(text)

        if BADGE in text:
            continue                      # already patched

        if "ico_androidauto.png" in text:
            node.text = (f'<html><head/><body><p><img src=":/{BADGE}"/>'
                         "</p></body></html>")
            changed = True
        elif "waiting for device" in flat:
            node.text = HEADING
            changed = True
        elif "plug in your device" in flat:
            node.text = SUBTITLE
            changed = True

    changed = move_widgets(root) or changed

    if changed:
        backup = path.with_suffix(path.suffix + ".frank-backup")
        if not backup.exists():
            shutil.copy2(path, backup)
        tree.write(path, encoding="UTF-8", xml_declaration=True)
    return changed


def patch_qrc(path: Path) -> bool:
    """Add the badge to the Qt resource bundle compiled into autoapp."""
    text = path.read_text()
    if BADGE in text:
        return False
    anchor = "<file>ico_androidauto.png</file>"
    if anchor not in text:
        sys.exit(f"{path}: cannot find {anchor} to anchor to")
    shutil.copy2(path, path.with_suffix(path.suffix + ".frank-backup"))
    path.write_text(text.replace(anchor, f"{anchor}\n        <file>{BADGE}</file>", 1))
    return True


SETUP_PATCH = """
    // FRANK: these four are setup controls, not driving controls.
    //
    // Normally this window is a two-second transition between
    // plugging a phone in and Android Auto appearing, shown over an
    // instrument cluster. A row of buttons there is clutter on a
    // screen nobody is meant to be reading.
    //
    // The dash summons this with --setup when the Android Auto
    // Options page needs them, and only then do they appear.
    const bool frankSetupMode = QCoreApplication::arguments().contains("--setup");
    ui_->pushButtonSettings->setVisible(frankSetupMode);
    ui_->pushButtonExit->setVisible(frankSetupMode);
    ui_->pushButtonToggleCursor->setVisible(frankSetupMode);
    ui_->pushButtonWirelessConnection->setVisible(frankSetupMode);
"""


def patch_mainwindow(path: Path) -> bool:
    """Hide the button row unless autoapp was started with --setup."""
    text = path.read_text()
    if "frankSetupMode" in text:
        return False
    anchor = ("    connect(ui_->pushButtonWirelessConnection, &QPushButton::clicked,"
              " this, &MainWindow::openConnectDialog);\n")
    if anchor not in text:
        sys.exit(f"{path}: cannot find the button connect block to anchor to")
    shutil.copy2(path, path.with_suffix(path.suffix + ".frank-backup"))
    path.write_text(text.replace(anchor, anchor + SETUP_PATCH, 1))
    return True


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: patch_splash.py <openauto-tree>")
    tree_root = Path(sys.argv[1])
    here = Path(__file__).resolve().parent

    ui = tree_root / "autoapp" / "UI" / "mainwindow.ui"
    qrc = tree_root / "autoapp" / "assets" / "resources.qrc"
    mainwindow = tree_root / "autoapp" / "UI" / "MainWindow.cpp"
    for p in (ui, qrc, mainwindow):
        if not p.is_file():
            sys.exit(f"not an openauto tree: {p} missing")

    badge_src = here / "assets" / BADGE
    if not badge_src.is_file():
        sys.exit(f"badge missing: {badge_src}")
    shutil.copy2(badge_src, qrc.parent / BADGE)

    did_qrc = patch_qrc(qrc)
    did_ui = patch_ui(ui)
    did_cpp = patch_mainwindow(mainwindow)

    if did_ui or did_qrc or did_cpp:
        print(f"  splash patched ({BADGE} in place, warnings and adverts removed)")
    else:
        print("  splash already patched")


if __name__ == "__main__":
    main()
