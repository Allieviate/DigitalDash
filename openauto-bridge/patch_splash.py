#!/usr/bin/env python3
"""Make OpenAuto's waiting screen look like FRANK's own boot screen.

The screen between plugging a phone in and Android Auto appearing is
autoapp/UI/mainwindow.ui - Qt Designer XML, with every piece of text in
a <string> element. So it is editable without touching C++.

Upstream it is a grey panel carrying a distraction warning, a "not
certified by Google" notice, two warning triangles, a link to the
upstream project and an advert for someone's 12V power supply. On a
dash in a car its owner built, shown for two seconds over an instrument
cluster, none of that earns its place.

What it becomes is the name phase of BootSequence.jsx: black, the Honda
badge with its red glow, FRAN in white and K in red set in Orbitron,
and the model line letterspaced underneath. Same artwork file, same
colours, same font - so plugging a phone in reads as the same machine
that booted a minute ago rather than somebody else's software.

What stays is the line crediting Android Auto to Google, now with
OpenAuto's own Android Auto mark beside it in place of the generic info
icon. That line is an attribution rather than a safety nag, it costs
nothing, and stripping a trademark notice is the only edit here with a
real edge to it.

Two things about Qt that this file exists to encode, both learned the
hard way on a screen that shipped broken:

  A QLabel with no text is not invisible. MainWindow carries a
  background-color, a Qt style sheet cascades that to every child, and
  in a .ui file document order is z-order - so emptying a label leaves
  an opaque rectangle painting over whatever was declared before it.
  Every label this script touches is given an explicit transparent
  background, and the warning widgets are removed rather than blanked.

  A QLabel does not scale a rich-text <img> to fit. It clips. Give the
  img explicit width and height attributes and Qt scales it properly -
  which is also why upstream's own heading reads "Waiting for devic"
  with the e missing.

Deterministic: every run patches the pristine .frank-backup rather than
whatever the last run left behind, so changing a heading here changes
it on the Pi instead of silently not matching any more.

    python3 openauto-bridge/patch_splash.py /opt/openauto/openauto
"""

import re
import shutil
import sys
import xml.etree.ElementTree as ET
from io import BytesIO
from pathlib import Path

BADGE = "frank_badge.png"
BACKUP_SUFFIX = ".frank-backup"

# Matched against the plain text inside each <string>, lowercased.
REMOVE_IF_CONTAINS = [
    "distraction may cause accidents",
    "not certified by google inc",
    "github.com/f1xpl/openauto",
    "12v power supply",
]

# Images referenced by <string> that should go with them.
REMOVE_IMAGES = ["ico_warning.png"]

# And the same widgets by name, for a tree an older version of this
# script already emptied - there the text matches nothing above.
REMOVE_NAMES = {
    "labelDistractionWarning",
    "labelDistractionWarningIcon",
    "labelCertificationWarning",
    "labelCertificationWarningIcon",
    "labelProjectHomePage",
    "label_2",                      # the 12V power supply advert
}

# Orbitron is what the dash sets FRANK in, and apply.sh installs it
# system-wide so Qt can find it. Named with a fallback because a font
# that fails to install should cost the wordmark its typeface, not its
# legibility - Qt falls through to the next family in the list.
FONT = "'Orbitron','DejaVu Sans',sans-serif"

# Qt's rich-text CSS subset has no letter-spacing, so the model line is
# spaced by hand, the way the boot screen's tracking-[0.4em] reads.
MODEL_LINE = ("D I G I T A L &#160;&#160;I N S T R U M E N T"
              " &#160;&#160;C L U S T E R")

TRADEMARK_TEXT = "AndroidAuto is registered trademark of Google Inc."

# Colours lifted from BootSequence.jsx rather than picked again:
#   #DC2626  the K, and the dash's red throughout
#   #a1a1aa  zinc-400, the model line under the wordmark
BADGE_HTML = (f'<html><head/><body><p align="center">'
              f'<img src=":/{BADGE}" width="210" height="210"/>'
              f'</p></body></html>')

HEADING = (f'<html><head/><body><p align="center">'
           f'<span style=" font-family:{FONT}; font-size:40pt;'
           f' font-weight:600; color:#ffffff;">FRAN</span>'
           f'<span style=" font-family:{FONT}; font-size:40pt;'
           f' font-weight:900; color:#DC2626;">K</span>'
           f'</p></body></html>')

SUBTITLE = (f'<html><head/><body><p align="center">'
            f'<span style=" font-family:{FONT}; font-size:9pt;'
            f' color:#a1a1aa;">{MODEL_LINE}</span>'
            f'</p></body></html>')

# OpenAuto ships this mark in its own assets and the badge label used
# to point at it, so it is already in the resource bundle - nothing new
# is drawn or added here, it just moves to the line that credits it.
AA_MARK = ('<html><head/><body><p>'
           '<img src=":/ico_androidauto.png" width="24" height="24"/>'
           '</p></body></html>')

TRADEMARK = (f'<html><head/><body><p>'
             f'<span style=" font-size:9pt; font-style:italic;'
             f' color:#8e8e9c;">{TRADEMARK_TEXT}</span>'
             f'</p></body></html>')

TEXT = {
    "label":                   BADGE_HTML,
    "labelWaitingForDevice":   HEADING,
    "labelPluginDeviceText":   SUBTITLE,
    "labelCopyrightsInfoIcon": AA_MARK,
    "labelTrademark":          TRADEMARK,
}

# 800x480. The badge and wordmark are centred on the full width, which
# they can only be because of the transparent backgrounds below - a
# full-width label with the window's background would paint over the
# button column. The centred text is narrow enough not to reach the
# buttons, which only appear under --setup anyway.
#
# The button column is widened from upstream's 161px and moved left to
# keep its right margin. "Wireless connection" wants 172px and was
# being cut off mid-word; a QPushButton clips its label exactly the way
# a QLabel does. Boxes here are deliberately larger than the text needs,
# because the Pi may fall back to a different font than this was
# measured in and a few px of slack costs nothing.
GEOMETRY = {
    "label":                        (295,  14, 210, 210),
    "labelWaitingForDevice":        (  0, 232, 800,  86),
    "labelPluginDeviceText":        (  0, 322, 800,  26),
    "labelCopyrightsInfoIcon":      (412, 441,  28,  28),
    "labelTrademark":               (444, 440, 340,  30),
    "pushButtonToggleCursor":       (605, 230, 180,  41),
    "pushButtonWirelessConnection": (605, 280, 180,  41),
    "pushButtonSettings":           (605, 330, 180,  41),
    "pushButtonExit":               (605, 380, 180,  41),
}

# Black, to match the boot screen, plus a button style - the window's
# background cascades to QPushButton too, and black buttons on a black
# window are four invisible rectangles.
WINDOW_STYLE = (
    "background-color: #000000;\n"
    "color: #eeeeec;\n"
    "QPushButton {\n"
    "    background-color: #1a1a1d;\n"
    "    color: #e8e8ec;\n"
    "    border: 1px solid #3a3a42;\n"
    "    border-radius: 6px;\n"
    "    padding: 6px;\n"
    "}\n"
    "QPushButton:pressed { background-color: #2a2a32; }\n"
)

TRANSPARENT = "background: transparent;"


def plain(html: str) -> str:
    """The visible text of a Qt rich-text string."""
    return re.sub(r"<[^>]+>", " ", html or "").lower()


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


def _set_property(widget, name: str, value: str, notr: bool = False) -> None:
    """Set a <property><string> on a widget, adding it if absent."""
    node = widget.find(f"./property[@name='{name}']/string")
    if node is None:
        prop = ET.SubElement(widget, "property", {"name": name})
        node = ET.SubElement(prop, "string")
        if notr:
            node.set("notr", "true")
    node.text = value


def _set_geometry(widget, rect_values) -> None:
    rect = widget.find("./property[@name='geometry']/rect")
    if rect is None:
        return
    for tag, value in zip(("x", "y", "width", "height"), rect_values):
        node = rect.find(tag)
        if node is not None:
            node.text = str(value)


def build_ui(source: Path) -> bytes:
    """The patched mainwindow.ui, built from a pristine one."""
    tree = ET.parse(source)
    root = tree.getroot()

    for parent in root.iter():
        for widget in list(parent.findall("widget")):
            if _should_remove(widget):
                parent.remove(widget)

    for widget in root.iter("widget"):
        name = widget.get("name")

        if widget.get("class") == "QMainWindow":
            _set_property(widget, "styleSheet", WINDOW_STYLE, notr=True)
            continue

        if name in GEOMETRY:
            _set_geometry(widget, GEOMETRY[name])

        # Buttons are moved but not restyled here - the window style
        # sheet above covers them, and giving a QPushButton a
        # transparent background would leave it an invisible hotspot.
        if name in TEXT:
            _set_property(widget, "text", TEXT[name])
            _set_property(widget, "styleSheet", TRANSPARENT, notr=True)

    out = BytesIO()
    tree.write(out, encoding="UTF-8", xml_declaration=True)
    return out.getvalue()


def patch_ui(path: Path) -> bool:
    """Rewrite the waiting screen. Patches the pristine file every run.

    Working from the backup rather than from the live file is what makes
    this re-runnable. Matching is on the text and names upstream ships;
    once a run has replaced "Waiting for device..." with the wordmark,
    a second run against the live file would find nothing to match and
    quietly do nothing - so a changed heading here would never reach
    the Pi, with no error to say why.
    """
    backup = path.with_suffix(path.suffix + BACKUP_SUFFIX)
    if not backup.exists():
        shutil.copy2(path, backup)

    patched = build_ui(backup)
    if patched == path.read_bytes():
        return False
    path.write_bytes(patched)
    return True


def patch_qrc(path: Path) -> bool:
    """Add the badge to the Qt resource bundle compiled into autoapp."""
    text = path.read_text()
    if BADGE in text:
        return False
    anchor = "<file>ico_androidauto.png</file>"
    if anchor not in text:
        sys.exit(f"{path}: cannot find {anchor} to anchor to")
    shutil.copy2(path, path.with_suffix(path.suffix + BACKUP_SUFFIX))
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
    shutil.copy2(path, path.with_suffix(path.suffix + BACKUP_SUFFIX))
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
