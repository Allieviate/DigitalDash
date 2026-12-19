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
and the model line letterspaced underneath - at the same sizes the boot
screen uses, from the same artwork file. Plugging a phone in should
read as the same machine that booted a minute ago.

What stays is the line crediting Android Auto to Google, now with
OpenAuto's own Android Auto mark beside it in place of the generic info
icon. That line is an attribution rather than a safety nag, it costs
nothing, and stripping a trademark notice is the only edit here with a
real edge to it.

Four things about Qt that this file exists to encode, each of them
learned off a screen that shipped broken:

  mainwindow.ui has no layout at all. Every widget carries absolute
  geometry from an 800x480 Designer canvas, so on the 1920-wide panel
  the whole screen stayed pinned in the top-left corner with black all
  around it. Qt does not centre anything by itself. This script builds
  a real QVBoxLayout, which is also why hiding the buttons outside
  --setup now closes the gap they left rather than leaving a hole.

  A QLabel does not scale a rich-text <img>. It clips. Give the img
  explicit width and height attributes and Qt scales it properly -
  which is also why upstream's own heading reads "Waiting for devic"
  with the e missing.

  A QLabel with no text is not invisible. MainWindow carries a
  background-color, a Qt style sheet cascades that to every child, and
  in a .ui file document order is z-order - so emptying a label leaves
  an opaque rectangle painting over whatever was declared before it.
  The warning widgets are removed rather than blanked.

  A QPushButton clips its label the same way a QLabel does.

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

# Sizes are BootSequence.jsx's own, for the 1920x720 panel both screens
# run on:
#
#   BootLogo size={224}        the badge
#   text-7xl                   72px, so 54pt
#   text-base                  16px, so 12pt
#
# The badge file is 512px square with the logo occupying 300 of that,
# so 224 of visible logo means asking Qt for 224 * 512/300 = 382.
BADGE_PX = 382
HEADING_PT = 54
SUBTITLE_PT = 12
TRADEMARK_PT = 11
AA_MARK_PX = 28
BUTTON_MIN_WIDTH = 200

# Qt's rich-text CSS subset has no letter-spacing, so the model line is
# spaced by hand, the way the boot screen's tracking-[0.4em] reads.
MODEL_LINE = ("D I G I T A L &#160;&#160;I N S T R U M E N T"
              " &#160;&#160;C L U S T E R")

TRADEMARK_TEXT = "AndroidAuto is registered trademark of Google Inc."

# Colours lifted from BootSequence.jsx rather than picked again:
#   #DC2626  the K, and the dash's red throughout
#   #a1a1aa  zinc-400, the model line under the wordmark
BADGE_HTML = (f'<html><head/><body><p align="center">'
              f'<img src=":/{BADGE}" width="{BADGE_PX}" height="{BADGE_PX}"/>'
              f'</p></body></html>')

HEADING = (f'<html><head/><body><p align="center">'
           f'<span style=" font-family:{FONT}; font-size:{HEADING_PT}pt;'
           f' font-weight:600; color:#ffffff;">FRAN</span>'
           f'<span style=" font-family:{FONT}; font-size:{HEADING_PT}pt;'
           f' font-weight:900; color:#DC2626;">K</span>'
           f'</p></body></html>')

SUBTITLE = (f'<html><head/><body><p align="center">'
            f'<span style=" font-family:{FONT}; font-size:{SUBTITLE_PT}pt;'
            f' color:#a1a1aa;">{MODEL_LINE}</span>'
            f'</p></body></html>')

# OpenAuto ships this mark in its own assets and the badge label used
# to point at it, so it is already in the resource bundle - nothing new
# is drawn or added here, it just moves to the line that credits it.
AA_MARK = (f'<html><head/><body><p>'
           f'<img src=":/ico_androidauto.png"'
           f' width="{AA_MARK_PX}" height="{AA_MARK_PX}"/>'
           f'</p></body></html>')

TRADEMARK = (f'<html><head/><body><p>'
             f'<span style=" font-size:{TRADEMARK_PT}pt; font-style:italic;'
             f' color:#8e8e9c;">{TRADEMARK_TEXT}</span>'
             f'</p></body></html>')

TEXT = {
    "label":                   BADGE_HTML,
    "labelWaitingForDevice":   HEADING,
    "labelPluginDeviceText":   SUBTITLE,
    "labelCopyrightsInfoIcon": AA_MARK,
    "labelTrademark":          TRADEMARK,
}

BUTTONS = [
    "pushButtonToggleCursor",
    "pushButtonWirelessConnection",
    "pushButtonSettings",
    "pushButtonExit",
]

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
    "    padding: 10px;\n"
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


def _string_property(parent, name: str, value: str, notr: bool = False) -> None:
    node = parent.find(f"./property[@name='{name}']/string")
    if node is None:
        prop = ET.SubElement(parent, "property", {"name": name})
        node = ET.SubElement(prop, "string")
        if notr:
            node.set("notr", "true")
    node.text = value


def _number_property(parent, name: str, value: int) -> None:
    prop = ET.SubElement(parent, "property", {"name": name})
    ET.SubElement(prop, "number").text = str(value)


def _drop_property(widget, name: str) -> None:
    for prop in list(widget.findall("property")):
        if prop.get("name") == name:
            widget.remove(prop)


def _spacer(name: str, vertical: bool, fixed: int | None = None):
    """A layout spacer. Expanding by default, fixed when given a size."""
    item = ET.Element("item")
    spacer = ET.SubElement(item, "spacer", {"name": name})
    orient = ET.SubElement(spacer, "property", {"name": "orientation"})
    ET.SubElement(orient, "enum").text = (
        "Qt::Vertical" if vertical else "Qt::Horizontal")
    if fixed is not None:
        st = ET.SubElement(spacer, "property", {"name": "sizeType"})
        ET.SubElement(st, "enum").text = "QSizePolicy::Fixed"
    hint = ET.SubElement(spacer, "property",
                         {"name": "sizeHint", "stdset": "0"})
    size = ET.SubElement(hint, "size")
    w, h = (0, fixed) if vertical else (fixed, 0)
    ET.SubElement(size, "width").text = str(w if w is not None else 0)
    ET.SubElement(size, "height").text = str(h if h is not None else 0)
    return item


def _row(name: str, children, *, pad_both_sides: bool):
    """A horizontal layout. Padded on both sides centres its children;
    padded on the left alone pushes them to the right."""
    item = ET.Element("item")
    layout = ET.SubElement(item, "layout",
                           {"class": "QHBoxLayout", "name": name})
    layout.append(_spacer(f"{name}Left", vertical=False))
    for child in children:
        child_item = ET.SubElement(layout, "item")
        child_item.append(child)
    if pad_both_sides:
        layout.append(_spacer(f"{name}Right", vertical=False))
    return item


def build_ui(source: Path) -> bytes:
    """The patched mainwindow.ui, built from a pristine one."""
    tree = ET.parse(source)
    root = tree.getroot()

    for parent in root.iter():
        for widget in list(parent.findall("widget")):
            if _should_remove(widget):
                parent.remove(widget)

    # Find the central widget structurally - it is the QMainWindow's own
    # child QWidget - rather than by name. Upstream calls it
    # "centralwidget", Qt Designer has also written "centralWidget", and
    # a name that does not match would mean no layout at all.
    central = None
    for widget in root.iter("widget"):
        if widget.get("class") != "QMainWindow":
            continue
        _string_property(widget, "styleSheet", WINDOW_STYLE, notr=True)
        for child in widget.findall("widget"):
            if child.get("class") == "QWidget":
                central = child
                break
        break
    if central is None:
        sys.exit("mainwindow.ui: no central widget under QMainWindow to lay out")

    # Pull the widgets out of their absolute positions. Anything not
    # named here is left exactly where it was rather than guessed at.
    held = {}
    for widget in list(central.findall("widget")):
        name = widget.get("name")
        if name not in TEXT and name not in BUTTONS:
            continue
        central.remove(widget)
        _drop_property(widget, "geometry")
        held[name] = widget

        if name in TEXT:
            _string_property(widget, "text", TEXT[name])
            # Transparent, because the window's background cascades and
            # an opaque label is what hid this screen once already.
            _string_property(widget, "styleSheet", TRANSPARENT, notr=True)
        else:
            # Buttons keep the window style sheet's chrome; a
            # transparent one would be an invisible hotspot.
            _number_property(widget, "minimumWidth", BUTTON_MIN_WIDTH)

    missing = [n for n in list(TEXT) + BUTTONS if n not in held]
    if missing:
        sys.exit(f"mainwindow.ui: expected widgets not found: {missing}")

    layout = ET.SubElement(central, "layout",
                           {"class": "QVBoxLayout", "name": "frankLayout"})
    for side in ("left", "top", "right", "bottom"):
        _number_property(layout, f"{side}Margin", 28)

    def add(widget):
        ET.SubElement(layout, "item").append(widget)

    layout.append(_spacer("frankTopSpace", vertical=True))
    add(held["label"])
    layout.append(_spacer("frankBadgeGap", vertical=True, fixed=12))
    add(held["labelWaitingForDevice"])
    add(held["labelPluginDeviceText"])
    layout.append(_spacer("frankButtonGap", vertical=True, fixed=40))

    # The buttons sit in a centred row. A layout gives hidden widgets no
    # space, so outside --setup this row collapses and the badge and
    # wordmark recentre on their own.
    layout.append(_row("frankButtonRow",
                       [held[name] for name in BUTTONS],
                       pad_both_sides=True))

    layout.append(_spacer("frankBottomSpace", vertical=True))
    layout.append(_row("frankTrademarkRow",
                       [held["labelCopyrightsInfoIcon"],
                        held["labelTrademark"]],
                       pad_both_sides=False))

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
