#!/usr/bin/env python3
"""
Generates 6 candidate cluster wireframes for FRANK at 1920x720.

These are ORIGINAL schematic wireframes: boxes, circles, ticks, labels.
No manufacturer artwork, colour, typeface or texture is reproduced.
Each file is a 1920x820 canvas: an 80px title band, then the live
1920x720 cluster area (translated down by 80), then a 20px footer rule.

Run:  python3 make_svgs.py
"""

import math
import os

W, H = 1920, 720          # live cluster area
TOP = 80                  # title band height
CANVAS_H = H + TOP + 20

OUT = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- primitives

STROKE = "#444"
LIGHT = "#999"
GUIDE = "#c8c8c8"
FILL = "none"

# ---- round 4: the gauges get colour; everything else stays line art ----
RED = "#c62828"          # redline band and lit over-rev segments
RED_TINT = "#f3dcdc"     # unlit redline segments
NEEDLE = "#1f1f1f"       # pointer body
FACE_TACH = "#f6e8e8"    # tinted tachometer face
FACE_SPEEDO = "#f8f8f8"  # neutral speedometer face
FACE_AUX = "#fbfbfb"     # secondary dials


def numeral_px(dia):
    """Round 1 set numerals at 8-9% of dial diameter, with a 25 px absolute
    floor. This is that rule, clamped so small dials stay legible and large
    ones do not turn cartoonish."""
    return max(24.0, min(48.0, 0.085 * dia))


def esc(s):
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


class Svg:
    def __init__(self, title, subtitle):
        self.p = []
        self.title = title
        self.subtitle = subtitle

    def add(self, s):
        self.p.append(s)

    # -- basic shapes (live-area coordinates) --
    def rect(self, x, y, w, h, rx=0, stroke=STROKE, sw=2, dash=None, fill=FILL):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" '
                 f'rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def circle(self, cx, cy, r, stroke=STROKE, sw=2, dash=None, fill=FILL):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}" '
                 f'stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def line(self, x1, y1, x2, y2, stroke=STROKE, sw=2, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" '
                 f'stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def text(self, x, y, s, size=18, anchor="middle", fill="#222", weight="normal",
             family="DejaVu Sans, Helvetica, Arial, sans-serif", ls=0):
        self.add(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{family}" '
                 f'font-size="{size}" font-weight="{weight}" fill="{fill}" '
                 f'text-anchor="{anchor}" letter-spacing="{ls}">{esc(s)}</text>')

    def path(self, d, stroke=STROKE, sw=2, dash=None, fill=FILL):
        da = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{da}/>')

    def arc(self, cx, cy, r, a0, a1, stroke=STROKE, sw=2, dash=None):
        """Arc from a0 to a1 (degrees, 0 = 3 o'clock, increasing = clockwise on screen)."""
        x0, y0 = cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0))
        x1, y1 = cx + r * math.cos(math.radians(a1)), cy + r * math.sin(math.radians(a1))
        large = 1 if abs(a1 - a0) > 180 else 0
        sweep = 1 if a1 > a0 else 0
        self.path(f"M {x0:.1f} {y0:.1f} A {r:.1f} {r:.1f} 0 {large} {sweep} {x1:.1f} {y1:.1f}",
                  stroke=stroke, sw=sw, dash=dash)

    # -- round 4: a real pointer --
    def needle(self, cx, cy, deg, length, inner=0.0, base_w=None, tail=True):
        """Tapered pointer: wide at the hub, narrow at the tip."""
        a = math.radians(deg)
        ux, uy = math.cos(a), math.sin(a)
        px, py = -uy, ux
        bw = base_w if base_w is not None else max(4.5, length * 0.050)
        tw = max(1.6, bw * 0.26)
        x0, y0 = cx + inner * ux, cy + inner * uy
        x1, y1 = cx + length * ux, cy + length * uy
        self.path(f"M {x0 + bw * px:.1f} {y0 + bw * py:.1f} "
                  f"L {x1 + tw * px:.1f} {y1 + tw * py:.1f} "
                  f"L {x1 - tw * px:.1f} {y1 - tw * py:.1f} "
                  f"L {x0 - bw * px:.1f} {y0 - bw * py:.1f} Z",
                  fill=NEEDLE, stroke=NEEDLE, sw=1)
        if tail and inner <= 0.1:
            tl = length * 0.15
            self.path(f"M {cx + bw * px:.1f} {cy + bw * py:.1f} "
                      f"L {cx - tl * ux + bw * .7 * px:.1f} {cy - tl * uy + bw * .7 * py:.1f} "
                      f"L {cx - tl * ux - bw * .7 * px:.1f} {cy - tl * uy - bw * .7 * py:.1f} "
                      f"L {cx - bw * px:.1f} {cy - bw * py:.1f} Z",
                      fill=NEEDLE, stroke=NEEDLE, sw=1)

    def hub(self, cx, cy, r):
        self.circle(cx, cy, r, fill=NEEDLE, sw=0)
        self.circle(cx, cy, r * 0.40, fill="#ffffff", sw=0)

    # -- composite elements --
    def dial(self, cx, cy, r, label, vmin, vmax, major, minor,
             a0=145.0, a1=395.0, numeral_values=None, redline_from=None,
             needle_at=None, numeral_size=None, show_hub=True, unit=None,
             unit_dy=None, label_pos="inside", label_size=None,
             face=None, needle_inner=0.0):
        """Round gauge. Ticks hang inward from the rim, numerals INSIDE the
        tick ring (the analogue-Honda convention). Default sweep 250 deg,
        a0=145 (about 7:50) to a1=395 (about 4:10) - see round-4-note.md:
        the angle is ASSUMED, not measured."""
        span = a1 - a0

        def ang(v):
            return a0 + span * (v - vmin) / (vmax - vmin)

        maj_len = max(10.0, r * 0.085)
        min_len = maj_len * 0.52

        self.circle(cx, cy, r, fill=(face or FACE_SPEEDO), stroke=STROKE, sw=2)

        # redline: a RED band sitting on the tick ring, not a grey fill
        if redline_from is not None:
            self.arc(cx, cy, r - maj_len / 2, ang(redline_from), a1,
                     stroke=RED, sw=maj_len)

        v = vmin
        while v <= vmax + 1e-9:
            a = math.radians(ang(v))
            is_major = abs((v - vmin) / major - round((v - vmin) / major)) < 1e-6
            ln = maj_len if is_major else min_len
            self.line(cx + (r - ln) * math.cos(a), cy + (r - ln) * math.sin(a),
                      cx + r * math.cos(a), cy + r * math.sin(a),
                      sw=3.2 if is_major else 1.4)
            v += minor

        # numerals, inboard of the ticks and clear of them
        nsz = numeral_size or numeral_px(2 * r)
        rx = r - maj_len - 12 - nsz * 0.50
        for v in (numeral_values if numeral_values is not None
                  else [vmin + i * major for i in range(int((vmax - vmin) / major) + 1)]):
            a = math.radians(ang(v))
            self.text(cx + rx * math.cos(a), cy + rx * math.sin(a) + nsz * 0.36,
                      f"{v:g}", size=nsz, weight="bold")

        if needle_at is not None:
            self.needle(cx, cy, ang(needle_at), r - maj_len - 5, inner=needle_inner)
        if show_hub:
            self.hub(cx, cy, max(7.0, r * 0.052))

        lsz = label_size or (17 if label_pos != "inside" else 16)
        if label_pos == "inside":
            # the 270 deg sweep leaves the dial's bottom centre empty - caption goes there
            self.text(cx, cy + r * 0.70, label, size=lsz, fill="#333", weight="bold", ls=1)
        elif label_pos == "above":
            self.text(cx, cy - r - 14, label, size=lsz, fill="#333", weight="bold", ls=1)
        else:
            self.text(cx, cy + r + 24, label, size=lsz, fill="#333", weight="bold", ls=1)
        if unit:
            self.text(cx, cy + (unit_dy if unit_dy is not None else r * 0.52), unit,
                      size=15, fill=LIGHT, ls=1)

    def hbar(self, x, y, w, h, label, vmin=0, vmax=100, ticks=5, redline_from=None,
             fillfrac=0.55, label_w=96, label_size=15, segs=None):
        """Horizontal bar gauge with label to its left."""
        self.text(x, y + h * 0.5 + 5, label, size=label_size, anchor="start",
                  fill="#333", weight="bold", ls=0.5)
        bx = x + label_w
        bw = w - label_w
        self.rect(bx, y, bw, h, rx=3)
        self.rect(bx, y, bw * fillfrac, h, fill="#ddd", stroke="none", sw=0)
        self.rect(bx, y, bw, h, rx=3)
        if segs:
            for i in range(1, segs):
                sx = bx + bw * i / segs
                self.line(sx, y, sx, y + h, stroke=GUIDE, sw=1)
        for i in range(ticks + 1):
            tx = bx + bw * i / ticks
            self.line(tx, y + h, tx, y + h + 7, sw=1.5)
        if redline_from is not None:
            rx0 = bx + bw * (redline_from - vmin) / (vmax - vmin)
            self.rect(rx0, y, bx + bw - rx0, h, fill="#bbb", stroke=STROKE, sw=1.5)
        return bx, bw

    def lamp(self, x, y, w, h, label, size=14):
        self.rect(x, y, w, h, rx=6, stroke=STROKE, sw=2)
        self.text(x + w / 2, y + h / 2 + size * 0.36, label, size=size, weight="bold", ls=0.5)

    def lamp_row(self, labels, x, y, w, h, gap, size=14):
        for i, lb in enumerate(labels):
            self.lamp(x + i * (w + gap), y, w, h, lb, size=size)

    def seg_bar(self, x, y, w, h, n, label, redline_frac=None, lit=0.6,
                label_pos="above", scale_labels=None, label_size=15):
        """Segmented bar (S2000 / Insight style)."""
        g = 3.0
        sw_ = (w - g * (n - 1)) / n
        for i in range(n):
            sx = x + i * (sw_ + g)
            is_lit = (i + 1) / n <= lit
            is_red = redline_frac is not None and (i / n) >= redline_frac
            self.rect(sx, y, sw_, h, rx=1,
                      fill=(RED if (is_red and is_lit) else RED_TINT if is_red
                            else "#ddd" if is_lit else "none"),
                      stroke=STROKE, sw=1)
        self.rect(x, y, w, h, rx=2, sw=2)
        if redline_frac is not None:
            rx0 = x + w * redline_frac
            self.line(rx0, y - 8, rx0, y + h + 8, stroke=RED, sw=2.5)
        if label_pos == "above":
            self.text(x, y - 12, label, size=label_size, anchor="start", weight="bold", ls=0.5)
        else:
            self.text(x, y + h + 22, label, size=label_size, anchor="start", weight="bold", ls=0.5)
        if scale_labels:
            for frac, txt in scale_labels:
                tx = x + w * frac
                self.line(tx, y + h, tx, y + h + 8, sw=1.5)
                self.text(tx, y + h + 28, txt, size=15, weight="bold")

    def digital(self, cx, cy, w, h, sample, label=None, sublabel=None, digit=None):
        """Large digital readout placeholder."""
        self.rect(cx - w / 2, cy - h / 2, w, h, rx=8, dash="7 6", stroke=LIGHT, sw=2)
        dz = digit or h * 0.78
        self.text(cx, cy + dz * 0.36, sample, size=dz, weight="bold", family="DejaVu Sans Mono, monospace")
        if label:
            self.text(cx, cy - h / 2 - 10, label, size=15, fill=LIGHT, ls=1.5)
        if sublabel:
            self.text(cx, cy + h / 2 + 22, sublabel, size=15, fill=LIGHT, ls=1.5)

    def arrow(self, cx, cy, s, direction, label=None):
        if direction == "left":
            d = f"M {cx+s:.1f} {cy-s:.1f} L {cx-s:.1f} {cy:.1f} L {cx+s:.1f} {cy+s:.1f} Z"
        else:
            d = f"M {cx-s:.1f} {cy-s:.1f} L {cx+s:.1f} {cy:.1f} L {cx-s:.1f} {cy+s:.1f} Z"
        self.path(d, sw=2)
        if label:
            self.text(cx, cy + s + 20, label, size=12, fill=LIGHT)

    def dim(self, x1, y1, x2, y2, label):
        """Dimension line with label."""
        self.line(x1, y1, x2, y2, stroke=GUIDE, sw=1, dash="6 5")
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        self.text(mx, my - 6, label, size=13, fill=LIGHT)

    def note(self, x, y, s, anchor="start", size=13):
        self.text(x, y, s, size=size, anchor=anchor, fill=LIGHT)

    def render(self):
        body = "\n".join("    " + s for s in self.p)
        return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{CANVAS_H}"
     viewBox="0 0 {W} {CANVAS_H}">
  <rect width="{W}" height="{CANVAS_H}" fill="#ffffff"/>
  <text x="28" y="36" font-family="DejaVu Sans, Helvetica, Arial, sans-serif"
        font-size="26" font-weight="bold" fill="#111">{esc(self.title)}</text>
  <text x="28" y="64" font-family="DejaVu Sans, Helvetica, Arial, sans-serif"
        font-size="16" fill="#666">{esc(self.subtitle)}</text>
  <text x="{W-28}" y="36" font-family="DejaVu Sans, Helvetica, Arial, sans-serif"
        font-size="16" fill="#666" text-anchor="end">live area 1920 x 720 px  (2.67:1)</text>
  <text x="{W-28}" y="60" font-family="DejaVu Sans, Helvetica, Arial, sans-serif"
        font-size="13" fill="#999" text-anchor="end">original wireframe - arrangement and proportion only</text>
  <g transform="translate(0,{TOP})">
    <rect x="0" y="0" width="{W}" height="{H}" fill="#ffffff" stroke="#111" stroke-width="3"/>
    <line x1="{W/2}" y1="0" x2="{W/2}" y2="{H}" stroke="#e4e4e4" stroke-width="1" stroke-dasharray="10 8"/>
    <line x1="0" y1="{H/2}" x2="{W}" y2="{H/2}" stroke="#e4e4e4" stroke-width="1" stroke-dasharray="10 8"/>
{body}
  </g>
</svg>
'''


def write(name, svg):
    p = os.path.join(OUT, name)
    with open(p, "w") as f:
        f.write(svg.render())
    print("wrote", p)


LAMPS = ["CHK ENG", "OIL", "TEMP", "FUEL", "SERVICE", "BRAKE", "ABS"]


# ------------------------------------------------------------------ layout A
def layout_a():
    s = Svg("A - Three-Dial Accord",
            "Lineage: 1985 Accord 'large three-dial meter' / 1990 Accord (speedometer centre, flanked by tachometer and fuel+temp)")

    # shift light bar
    s.rect(460, 18, 1000, 30, rx=4)
    for i in range(1, 12):
        s.line(460 + 1000 * i / 12, 18, 460 + 1000 * i / 12, 48, stroke=GUIDE, sw=1)
    s.note(460, 12, "SHIFT LIGHT BAR  1000 x 30  (12 segments, fills L>R, last 2 = over-rev)")

    # gear + turn arrows
    s.rect(900, 66, 120, 86, rx=8)
    s.text(960, 126, "3", size=70, weight="bold", family="DejaVu Sans Mono, monospace")
    s.note(960, 60, "GEAR  R/N/1-6", anchor="middle")
    s.arrow(790, 109, 26, "left", "TURN L")
    s.arrow(1130, 109, 26, "right", "TURN R")

    # centre speedometer
    s.dial(960, 400, 248, "MPH", 0, 160, 20, 5,
           needle_at=55, numeral_values=[0, 20, 40, 60, 80, 100, 120, 140, 160])
    s.digital(960, 372, 300, 132, "55", label="DIGITAL SPEED", sublabel="MPH")

    # left tachometer
    s.dial(400, 400, 212, "x1000 r/min", 0, 8, 1, 0.25,
           needle_at=3.1, redline_from=7)
    s.digital(400, 470, 168, 56, "3100", sublabel="RPM", digit=38)
    s.note(400, 162, "TACHOMETER  424 dia", anchor="middle")
    s.note(1216, 148, "SPEEDOMETER  496 dia")

    # right secondary bar stack
    s.rect(1246, 196, 620, 408, rx=10, stroke=GUIDE, sw=2, dash="8 7")
    s.note(1556, 188, "SECONDARY BAR GAUGES", anchor="middle")
    rows = [("COOLANT", 0.58, None), ("OIL PRESS", 0.62, None),
            ("FUEL", 0.40, None), ("VOLTS", 0.70, None)]
    for i, (lb, fr, rl) in enumerate(rows):
        s.hbar(1272, 226 + i * 94, 568, 46, lb, fillfrac=fr, ticks=4, label_w=118)

    # warning lamps - single bottom band
    s.lamp_row(LAMPS, 498, 658, 120, 46, 14)
    s.note(60, 694, "WARNING LAMPS  7 x (120 x 46), single band, lower centre")
    s.note(1860, 694, "secondary bar stack  620 x 408", anchor="end")
    return s


# ------------------------------------------------------------------ layout B
def layout_b():
    s = Svg("B - NSX Six-Gauge Row",
            "Lineage: 1991 NSX 'six-gauge electric analogue' - tach + speedo large and central, with coolant/oil left and fuel/volts right")

    s.rect(300, 16, 1320, 28, rx=4)
    for i in range(1, 16):
        s.line(300 + 1320 * i / 16, 16, 300 + 1320 * i / 16, 44, stroke=GUIDE, sw=1)
    s.note(300, 62, "SHIFT LIGHT BAR  1320 x 28")

    # gear centre top + turn arrows
    s.rect(902, 58, 120, 82, rx=8)
    s.text(962, 116, "3", size=66, weight="bold", family="DejaVu Sans Mono, monospace")
    s.note(962, 164, "GEAR  R/N/1-6", anchor="middle")
    s.arrow(846, 99, 24, "left", "TURN L")
    s.arrow(1078, 99, 24, "right", "TURN R")

    # two big dials
    s.dial(700, 392, 252, "x1000 r/min", 0, 8, 1, 0.25,
           needle_at=3.1, redline_from=7)
    s.digital(700, 472, 170, 54, "3100", sublabel="RPM", digit=37)
    s.dial(1230, 392, 252, "MPH", 0, 160, 20, 5,
           needle_at=55, numeral_values=[0, 20, 40, 60, 80, 100, 120, 140, 160])
    s.digital(1230, 368, 272, 120, "55", sublabel="MPH")

    # four small dials (bar gauges converted to dials)
    for (cx, cy, lb, nv) in [(142, 232, "COOLANT", 0.45), (142, 492, "OIL PRESS", 0.6),
                             (1788, 232, "FUEL", 0.35), (1788, 492, "VOLTS", 0.65)]:
        s.dial(cx, cy, 96, lb, 0, 10, 5, 1, a0=150, a1=390, needle_at=nv * 10,
               numeral_values=[0, 5, 10], numeral_size=15, label_pos="below",
               label_size=15)
    s.note(142, 654, "4 small dials = the NSX set:", anchor="middle")
    s.note(142, 672, "coolant / oil / fuel / volts,", anchor="middle")
    s.note(142, 690, "FRANK's exact 4 secondaries", anchor="middle")
    s.note(1788, 654, "swap to stacked bars in the", anchor="middle")
    s.note(1788, 672, "same 192 x 400 footprint if", anchor="middle")
    s.note(1788, 690, "the dial variant reads busy", anchor="middle")

    # lamps
    s.lamp_row(LAMPS, 541, 656, 110, 44, 12, size=13)
    s.note(962, 626, "WARNING LAMPS  7 x (110 x 44), band below the two dial bottoms", anchor="middle")
    s.note(700, 118, "TACHOMETER  504 dia", anchor="middle")
    s.note(1230, 118, "SPEEDOMETER  504 dia", anchor="middle")
    return s


# ------------------------------------------------------------------ layout C
def layout_c():
    s = Svg("C - S2000 Bar Tach",
            "Lineage: 1999 S2000 digital meter - full-width horizontal bar tachometer over a large digital speed readout")

    # discrete shift bar
    s.rect(760, 14, 400, 22, rx=3)
    for i in range(1, 10):
        s.line(760 + 400 * i / 10, 14, 760 + 400 * i / 10, 36, stroke=GUIDE, sw=1)
    s.note(60, 26, "SHIFT LIGHT  400 x 22, centred  (the bar tach itself also flashes at redline)")

    # full width bar tach
    bx, by, bw, bh = 200, 52, 1520, 84
    s.seg_bar(bx, by, bw, bh, 40, "", redline_frac=0.875, lit=0.39,
              scale_labels=[(i / 8, f"{i}") for i in range(9)])
    s.note(bx, 192, "BAR TACHOMETER  1520 x 84  40 segments = 200 rpm each  (S2000 used 85 segments of 100 rpm)", size=13)
    s.note(bx + bw * 0.875, 208, "REDLINE 7000 rpm -> segment 36, x=1530", size=13)
    s.text(bx + bw + 8, by + bh + 28, "x1000", size=15, anchor="start", fill=LIGHT)

    s.arrow(110, 94, 30, "left", "TURN L")
    s.arrow(1810, 94, 30, "right", "TURN R")

    # centre block
    s.digital(960, 322, 520, 190, "55", label="DIGITAL SPEED", sublabel="MPH")
    s.digital(395, 322, 230, 96, "3100", label="RPM", digit=62)
    s.rect(1430, 274, 190, 96, rx=8)
    s.text(1525, 354, "3", size=76, weight="bold", family="DejaVu Sans Mono, monospace")
    s.note(1525, 268, "GEAR", anchor="middle")

    # shallow analogue speedo arc: 0 at the LEFT end, 160 at the RIGHT end
    cx, cy, r = 960, 258, 330
    s.arc(cx, cy, r, 40, 140, sw=2)
    for i in range(0, 161, 5):
        a = math.radians(140 - 100 * i / 160)          # left -> right
        major = (i % 20 == 0)
        ln = 22 if major else 11
        s.line(cx + r * math.cos(a), cy + r * math.sin(a),
               cx + (r + ln) * math.cos(a), cy + (r + ln) * math.sin(a),
               sw=3 if major else 1.5)
        if major:
            s.text(cx + (r - 28) * math.cos(a), cy + (r - 28) * math.sin(a) + 6,
                   str(i), size=20, weight="bold")
    # needle from the arc centre
    an = math.radians(140 - 100 * 55 / 160)
    px_, py_ = cx + (r + 4) * math.cos(an), cy + (r + 4) * math.sin(an)
    ux, uy = math.cos(an), math.sin(an)
    s.path(f"M {px_:.1f} {py_:.1f} L {px_+34*ux-13*uy:.1f} {py_+34*uy+13*ux:.1f} "
           f"L {px_+34*ux+13*uy:.1f} {py_+34*uy-13*ux:.1f} Z", fill="#444", sw=1)
    s.note(960, 616, "ANALOGUE SPEEDOMETER  100 deg arc, r=330, 0 at left, ticks outward, numerals inside", anchor="middle")

    # bar gauges split left/right
    for i, (lb, fr) in enumerate([("COOLANT", 0.58), ("OIL PRESS", 0.62)]):
        s.hbar(60, 480 + i * 66, 400, 44, lb, fillfrac=fr, ticks=4, label_w=112, label_size=14)
    for i, (lb, fr) in enumerate([("FUEL", 0.40), ("VOLTS", 0.70)]):
        s.hbar(1460, 480 + i * 66, 400, 44, lb, fillfrac=fr, ticks=4, label_w=112, label_size=14)

    # lamps
    s.lamp_row(LAMPS, 540, 652, 120, 46, 14)
    s.note(60, 694, "WARNING LAMPS  7 x (120 x 46), bottom centre, under the speedometer arc")
    return s


# ------------------------------------------------------------------ layout D
def layout_d():
    s = Svg("D - Two-Tier Civic (digi-analog)",
            "Lineage: 2006-11 Civic - upper tier digital speed + fuel + temp, lower tier analogue tach + indicators")

    s.line(0, 330, W, 330, stroke="#111", sw=2.5)
    s.note(24, 322, "TIER DIVIDE  y=330  (upper 330 / lower 390)")

    # upper tier
    s.rect(560, 12, 800, 26, rx=4)
    for i in range(1, 10):
        s.line(560 + 800 * i / 10, 12, 560 + 800 * i / 10, 38, stroke=GUIDE, sw=1)
    s.note(60, 64, "SHIFT LIGHT BAR  800 x 26, centred on the upper tier")

    s.digital(960, 182, 520, 176, "55", label="DIGITAL SPEED  (primary)", sublabel="MPH")
    s.arrow(636, 182, 30, "left", "TURN L")
    s.arrow(1284, 182, 30, "right", "TURN R")
    s.hbar(70, 158, 440, 48, "FUEL", fillfrac=0.40, ticks=4, label_w=104)
    s.hbar(1410, 158, 440, 48, "COOLANT", fillfrac=0.58, ticks=4, label_w=118)
    s.note(960, 300, "odo / trip / outside temp strip", anchor="middle")

    # lower tier
    s.dial(700, 512, 172, "x1000", 0, 8, 1, 0.5,
           needle_at=3.1, redline_from=7, numeral_size=22)
    s.note(700, 708, "TACHOMETER  344 dia", anchor="middle")
    s.note(1220, 690, "SPEEDOMETER  296 dia", anchor="middle")
    s.dial(1220, 512, 148, "MPH", 0, 160, 40, 10,
           needle_at=55, numeral_values=[0, 40, 80, 120, 160], numeral_size=19)
    s.rect(900, 410, 120, 86, rx=8)
    s.text(960, 470, "3", size=68, weight="bold", family="DejaVu Sans Mono, monospace")
    s.note(960, 404, "GEAR", anchor="middle")
    s.digital(960, 560, 160, 52, "3100", sublabel="RPM", digit=36)

    for i, (lb, fr) in enumerate([("OIL PRESS", 0.62), ("VOLTS", 0.70)]):
        s.hbar(60, 426 + i * 74, 420, 46, lb, fillfrac=fr, ticks=4, label_w=118, label_size=14)

    s.lamp_row(LAMPS[:4], 1420, 400, 102, 44, 12, size=12)
    s.lamp_row(LAMPS[4:], 1420, 468, 102, 44, 12, size=12)
    s.note(1420, 392, "WARNING LAMPS  4 + 3, lower tier, right")
    s.note(1420, 544, "(the 2006 Civic grouped its indicators in the lower tier)")
    return s


# ------------------------------------------------------------------ layout E
def layout_e():
    s = Svg("E - Type R Triple Ring + Top REV Bar",
            "Lineage: 2015 Civic Type R - REV indicator across the top, three rings: speedo left, info centre, tach right")

    # REV bar lighting inward from both ends
    rx0, rw = 180, 1560
    s.rect(rx0, 16, rw, 36, rx=4)
    n = 26
    for i in range(1, n):
        s.line(rx0 + rw * i / n, 16, rx0 + rw * i / n, 52, stroke=GUIDE, sw=1)
    for i in range(n):
        if i < 5 or i >= n - 5:
            s.rect(rx0 + rw * i / n + 1, 17, rw / n - 2, 34, fill="#ddd", stroke="none", sw=0)
    s.note(60, 74, "REV INDICATOR  1560 x 36 - lights from BOTH ENDS inward, blinks at the shift point")

    # lamps top, split 4 + 3
    s.lamp_row(LAMPS[:4], 60, 94, 108, 42, 14, size=12)
    s.lamp_row(LAMPS[4:], 1452, 94, 128, 42, 14, size=12)
    s.note(60, 154, "WARNING LAMPS  4 left", size=12)
    s.note(1452, 154, "+ 3 right, both under the REV bar", size=12)
    s.arrow(884, 112, 24, "left", "TURN L")
    s.arrow(1036, 112, 24, "right", "TURN R")

    # three rings
    s.note(430, 182, "SPEEDOMETER  428 dia", anchor="middle")
    s.note(1490, 156, "TACHOMETER  480 dia", anchor="middle")
    s.dial(430, 412, 214, "MPH", 0, 160, 20, 5, needle_at=55,
           numeral_values=[0, 20, 40, 60, 80, 100, 120, 140, 160], numeral_size=22)
    s.circle(960, 412, 245)
    s.circle(960, 412, 219, stroke=GUIDE, sw=1, dash="4 6")
    s.digital(960, 372, 268, 128, "55", sublabel="MPH")
    s.rect(900, 452, 120, 76, rx=8)
    s.text(960, 508, "3", size=60, weight="bold", family="DejaVu Sans Mono, monospace")
    s.digital(960, 566, 150, 44, "3100", digit=32)
    s.text(960, 200, "CENTRE INFO RING  speed / gear / rpm",
           size=16, weight="bold", fill="#333", anchor="middle")
    s.dial(1490, 412, 240, "x1000 r/min", 0, 8, 1, 0.25,
           needle_at=3.1, redline_from=7)

    # four bars across the bottom
    for i, (lb, fr) in enumerate([("COOLANT", 0.58), ("OIL PRESS", 0.62)]):
        s.hbar(60 + i * 400, 670, 380, 34, lb, fillfrac=fr, ticks=4, label_w=106, label_size=13)
    for i, (lb, fr) in enumerate([("FUEL", 0.40), ("VOLTS", 0.70)]):
        s.hbar(1080 + i * 400, 670, 380, 34, lb, fillfrac=fr, ticks=4, label_w=106, label_size=13)
    s.note(60, 656, "SECONDARY BARS  4 x 380 across the bottom edge, 34 px tall")
    return s


# ------------------------------------------------------------------ layout F
def layout_f():
    s = Svg("F - Insight Three-Zone Segmented",
            "Lineage: 2000 Insight electronic display - left engine zone, centre speed zone, right energy zone; segmented bars, no round dials")

    s.line(620, 0, 620, 616, stroke="#111", sw=2)
    s.line(1300, 0, 1300, 616, stroke="#111", sw=2)
    s.line(0, 616, W, 616, stroke="#111", sw=2)
    s.note(24, 22, "ZONE 1  ENGINE  0-620")
    s.note(644, 22, "ZONE 2  SPEED  620-1300")
    s.note(1324, 22, "ZONE 3  ENERGY + SUPPLY  1300-1920")

    # zone 1
    s.seg_bar(70, 150, 500, 56, 32, "RPM  0-8000  (32 segments = 250 rpm)",
              redline_frac=0.875, lit=0.39,
              scale_labels=[(i / 8, f"{i}") for i in range(0, 9, 2)])
    s.digital(320, 300, 240, 86, "3100", sublabel="RPM", digit=56)
    s.seg_bar(70, 420, 500, 44, 20, "COOLANT", lit=0.58)
    s.note(70, 520, "Insight showed rpm and coolant as", size=13)
    s.note(70, 538, "segmented analogue displays in the", size=13)
    s.note(70, 556, "left third of the pod", size=13)

    # zone 2
    s.rect(680, 12, 560, 26, rx=4)
    for i in range(1, 8):
        s.line(680 + 560 * i / 8, 12, 680 + 560 * i / 8, 38, stroke=GUIDE, sw=1)
    s.note(680, 62, "SHIFT LIGHT BAR  560 x 26")
    s.digital(960, 230, 520, 200, "55", label="DIGITAL SPEED  (primary instrument)", sublabel="MPH")
    s.arrow(668, 230, 28, "left", "TURN L")
    s.arrow(1252, 230, 28, "right", "TURN R")
    s.seg_bar(680, 400, 560, 46, 32, "", lit=0.34,
              scale_labels=[(i / 160, str(i)) for i in [0, 40, 80, 120, 160]])
    s.note(680, 390, "SPEEDOMETER 0-160 as a 32-segment bar (5 mph per segment)", size=13)
    s.rect(900, 492, 120, 80, rx=8)
    s.text(960, 550, "3", size=62, weight="bold", family="DejaVu Sans Mono, monospace")
    s.note(1032, 540, "GEAR  R/N/1-6", anchor="start")

    # zone 3
    for i, (lb, fr) in enumerate([("FUEL", 0.40), ("OIL PRESS", 0.62), ("VOLTS", 0.70)]):
        s.hbar(1330, 150 + i * 110, 560, 50, lb, fillfrac=fr, ticks=4, label_w=128)
    s.note(1330, 500, "spare slot: boost / IAT / throttle %", size=13)
    s.rect(1330, 512, 560, 56, rx=6, stroke=GUIDE, sw=2, dash="8 7")

    s.lamp_row(LAMPS, 200, 648, 200, 50, 20, size=16)
    s.note(960, 636, "WARNING LAMPS  7 x (200 x 50)  full-width single row along the bottom", anchor="middle")
    return s


if __name__ == "__main__":
    write("A-three-dial-accord.svg", layout_a())
    write("B-nsx-six-gauge.svg", layout_b())
    write("C-s2000-bar-tach.svg", layout_c())
    write("D-two-tier-civic.svg", layout_d())
    write("E-type-r-triple-ring.svg", layout_e())
    write("F-insight-three-zone.svg", layout_f())
