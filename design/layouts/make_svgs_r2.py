#!/usr/bin/env python3
"""
Round 2: eight further candidate cluster wireframes for FRANK at 1920x720.

Continues the lettering from round 1 (A-F) with G-N. Imports the round-1
primitives from make_svgs.py so the visual language is identical: same
1920x720 live area, same 80px title band, same line weights.

These are ORIGINAL schematic wireframes - boxes, circles, ticks, labels.
No manufacturer artwork, colour, typeface or texture is reproduced, and
none of these is a pixel-faithful recreation of any specific OEM cluster.

Full signal set carried by every layout:
  rpm, speed, gear, coolant, intake air temp, oil pressure, fuel %,
  battery voltage, throttle %, MAP, boost, VTEC
Full lamp set carried by every layout:
  CHECK ENGINE, OIL PRESSURE, TEMP HIGH, LOW FUEL, SERVICE, BRAKE, ABS

Run:  python3 make_svgs_r2.py
"""

import math
import os

from make_svgs import Svg, LAMPS, W, H, STROKE, LIGHT, GUIDE

OUT = os.path.dirname(os.path.abspath(__file__))

MONO = "DejaVu Sans Mono, monospace"

# One consistent sample vehicle state across all eight drawings:
# light-throttle cruise, 3100 rpm, 55 mph, 3rd gear, engine warm, NA (vacuum).
S_RPM, S_SPD, S_GEAR = "3100", "55", "3"
S_COOL, S_IAT, S_OIL = "190F", "104F", "48psi"
S_FUEL, S_VOLT = "62%", "14.1V"
S_THR, S_MAP, S_BOOST = "18%", "40kPa", "-8.9"
S_VTEC = "VTEC  OFF"


class Svg2(Svg):
    """Round-1 primitives plus the few extra shapes round 2 needs."""

    # -- small labelled data box ------------------------------------------
    def chip(self, cx, cy, w, h, label, value, vsize=None, dashed=False):
        self.rect(cx - w / 2, cy - h / 2, w, h, rx=6, stroke=GUIDE, sw=1.5,
                  dash="5 5" if dashed else None)
        self.text(cx - w / 2 + 11, cy - h / 2 + 17, label, size=12,
                  anchor="start", fill="#666", ls=0.6)
        self.text(cx + w / 2 - 11, cy + h / 2 - 9, value,
                  size=vsize or h * 0.44, anchor="end", weight="bold",
                  family=MONO)

    def chip_grid(self, items, x0, y0, w, h, gx, gy, cols):
        for i, (lb, val) in enumerate(items):
            c, r = i % cols, i // cols
            self.chip(x0 + w / 2 + c * (w + gx), y0 + h / 2 + r * (h + gy),
                      w, h, lb, val)

    # -- vertical segmented column ----------------------------------------
    def vseg(self, x, y, w, h, n, label, redline_frac=None, lit=0.5,
             scale=None, label_size=14):
        g = 3.0
        sh = (h - g * (n - 1)) / n
        for i in range(n):                       # i = 0 at the BOTTOM
            sy = y + h - (i + 1) * sh - i * g
            frac = (i + 1) / n
            is_lit = frac <= lit
            is_red = redline_frac is not None and (i / n) >= redline_frac
            self.rect(x, sy, w, sh, rx=1,
                      fill=("#999" if is_red and is_lit else
                            "#ddd" if is_lit else "none"),
                      stroke=STROKE, sw=1)
        self.rect(x, y, w, h, rx=2, sw=2)
        if redline_frac is not None:
            ry = y + h * (1 - redline_frac)
            self.line(x - 9, ry, x + w + 9, ry, sw=2.5)
        self.text(x + w / 2, y + h + 24, label, size=label_size,
                  weight="bold", ls=0.5)
        for frac, txt in (scale or []):
            ty = y + h * (1 - frac)
            self.line(x + w, ty, x + w + 8, ty, sw=1.5)
            self.text(x + w + 13, ty + 5, txt, size=13, anchor="start",
                      fill=LIGHT)

    # -- vertical bar (continuous) ----------------------------------------
    def vbar(self, x, y, w, h, label, fillfrac=0.5, ticks=4, label_size=13):
        self.rect(x, y, w, h, rx=3)
        self.rect(x, y + h * (1 - fillfrac), w, h * fillfrac,
                  fill="#ddd", stroke="none", sw=0)
        self.rect(x, y, w, h, rx=3)
        for i in range(ticks + 1):
            ty = y + h * i / ticks
            self.line(x + w, ty, x + w + 7, ty, sw=1.5)
        self.text(x + w / 2, y + h + 22, label, size=label_size,
                  weight="bold", ls=0.5)

    # -- 1983 Accord "horizontal pointer meter" ---------------------------
    def pointer_meter(self, x, y, w, h, label, frac, normal=(0.40, 0.62),
                      note=None):
        """Needle lies horizontal at zero, rises, and sits straight up at
        normal running value. Honda's own 1983 Accord analogue device."""
        cx, cy = x + w / 2, y + h
        r = min(w / 2 - 8, h - 10)
        self.arc(cx, cy, r, 180, 360, sw=2)
        self.line(x + w / 2 - r - 6, cy, x + w / 2 + r + 6, cy,
                  stroke=GUIDE, sw=1, dash="5 5")
        for i in range(11):                       # ticks every 10 %
            a = math.radians(180 + 180 * i / 10)
            ln = 16 if i % 5 == 0 else 8
            self.line(cx + (r - ln) * math.cos(a), cy + (r - ln) * math.sin(a),
                      cx + r * math.cos(a), cy + r * math.sin(a),
                      sw=3 if i % 5 == 0 else 1.5)
        a0, a1 = 180 + 180 * normal[0], 180 + 180 * normal[1]
        self.arc(cx, cy, r - 20, a0, a1, stroke="#222", sw=8)
        self.text(cx, cy - r + 34, "NORMAL", size=11, fill=LIGHT, ls=1)
        an = math.radians(180 + 180 * frac)
        self.line(cx, cy, cx + (r - 12) * math.cos(an),
                  cy + (r - 12) * math.sin(an), sw=4)
        self.circle(cx, cy, 6, fill="#444", sw=0)
        self.text(cx, cy + 22, label, size=14, weight="bold", ls=0.5)
        if note:
            self.text(cx, cy + 40, note, size=11, fill=LIGHT)

    # -- LED rev strip that lights from both ends inward ------------------
    def revbar(self, x, y, w, h, n=26, lit_ends=5, caption=None):
        self.rect(x, y, w, h, rx=4)
        for i in range(1, n):
            self.line(x + w * i / n, y, x + w * i / n, y + h,
                      stroke=GUIDE, sw=1)
        for i in range(n):
            if i < lit_ends or i >= n - lit_ends:
                self.rect(x + w * i / n + 1, y + 1, w / n - 2, h - 2,
                          fill="#ddd", stroke="none", sw=0)
        if caption:
            self.note(x, y + h + 18, caption, size=12)

    # -- element hidden by the active profile -----------------------------
    def ghost(self, cx, cy, w, h, label):
        self.rect(cx - w / 2, cy - h / 2, w, h, rx=6, stroke="#cfcfcf",
                  sw=1.5, dash="4 6")
        self.line(cx - w / 2, cy + h / 2, cx + w / 2, cy - h / 2,
                  stroke="#e2e2e2", sw=1)
        self.text(cx, cy + 4, label, size=12, fill="#bbb", ls=0.5)

    # ================================================== round-3 primitives
    # Added after photographs were viewed. See round-3-report.md.

    def ring_outside(self, cx, cy, r, vmin, vmax, major, minor, a0=135.0,
                     a1=405.0, numeral_values=None, numeral_size=None,
                     redline_from=None, value=None, band=18, caption=None,
                     caption_dy=None):
        """Ring gauge with the numerals OUTSIDE the tick band and the centre
        left empty for a widget. This is the FL5 convention, which is the
        opposite of the analogue-Honda convention used by round 1's dial()."""
        span = a1 - a0

        def ang(v):
            return a0 + span * (v - vmin) / (vmax - vmin)

        if redline_from is not None:                      # shaded redline zone
            self.arc(cx, cy, r - band / 2, ang(redline_from), a1,
                     stroke="#bbb", sw=band)
        if value is not None:                             # swept value fill
            self.arc(cx, cy, r - band / 2, a0, ang(value), stroke="#ddd",
                     sw=band)
        self.arc(cx, cy, r, a0, a1, sw=2)
        self.arc(cx, cy, r - band, a0, a1, stroke=GUIDE, sw=1)

        v = vmin
        while v <= vmax + 1e-9:
            a = math.radians(ang(v))
            is_major = abs((v - vmin) / major - round((v - vmin) / major)) < 1e-6
            ln = band if is_major else band * 0.55
            self.line(cx + (r - ln) * math.cos(a), cy + (r - ln) * math.sin(a),
                      cx + r * math.cos(a), cy + r * math.sin(a),
                      sw=3 if is_major else 1.5)
            v += minor

        nsz = numeral_size or max(14, int(r * 0.15))
        rr = r + 13 + nsz * 0.55
        for v in (numeral_values if numeral_values is not None
                  else [vmin + i * major
                        for i in range(int((vmax - vmin) / major) + 1)]):
            a = math.radians(ang(v))
            self.text(cx + rr * math.cos(a), cy + rr * math.sin(a) + nsz * 0.36,
                      f"{v:g}", size=nsz, weight="bold")

        if value is not None:                             # short pointer tick
            a = math.radians(ang(value))
            self.line(cx + (r - band - 4) * math.cos(a),
                      cy + (r - band - 4) * math.sin(a),
                      cx + (r + 6) * math.cos(a), cy + (r + 6) * math.sin(a),
                      sw=5)
        if caption:
            self.text(cx, cy + (caption_dy if caption_dy is not None else r + 46),
                      caption, size=16, weight="bold", fill="#333", ls=1)

    def widget(self, cx, cy, r, title, lines, note=None):
        """The configurable widget that sits in the middle of an FL5 ring.
        In the photographed car these held a stopwatch and a G-meter."""
        self.circle(cx, cy, r, stroke=GUIDE, sw=1.5, dash="6 6")
        self.text(cx, cy - r + 20, title, size=11, fill="#888", ls=1)
        for i, (lb, val) in enumerate(lines):
            y = cy - 6 + i * 40
            self.text(cx - r + 16, y, lb, size=12, anchor="start", fill="#666")
            self.text(cx + r - 16, y, val, size=19, anchor="end",
                      weight="bold", family=MONO)
        if note:
            self.text(cx, cy + r - 12, note, size=10, fill="#aaa")

    @staticmethod
    def _cy(t, yl, yr, p=1.6):
        return yr + (yl - yr) * (1 - t) ** p

    def curved_seg_bar(self, x0, x1, yl, yr, h, n=40, redline_frac=0.875,
                       lit=0.39, numerals=None, p=1.6, gap=3.0):
        """Segmented bar tachometer that sweeps up from the left and flattens
        toward the right - the shape shared by the FL5's Bar and +R designs."""
        span = x1 - x0
        seg = (span - gap * (n - 1)) / n
        for i in range(n):
            xs = x0 + i * (seg + gap)
            tm = (xs + seg / 2 - x0) / span
            ym = self._cy(tm, yl, yr, p)
            d = 0.004
            ta, tb = max(0.0, tm - d), min(1.0, tm + d)
            ang = math.degrees(math.atan2(self._cy(tb, yl, yr, p) - self._cy(ta, yl, yr, p),
                                          (tb - ta) * span))
            frac = (i + 1) / n
            is_lit = frac <= lit
            is_red = (i / n) >= redline_frac
            fill = ("#999" if (is_red and is_lit) else "#eee" if is_red
                    else "#ddd" if is_lit else "none")
            self.add(f'<g transform="translate({xs + seg / 2:.1f},{ym:.1f}) '
                     f'rotate({ang:.2f})"><rect x="{-seg / 2:.1f}" y="{-h / 2:.1f}" '
                     f'width="{seg:.1f}" height="{h:.1f}" rx="1" fill="{fill}" '
                     f'stroke="{STROKE}" stroke-width="1"/></g>')
        rx0 = x0 + span * redline_frac
        ry0 = self._cy(redline_frac, yl, yr, p)
        self.line(rx0, ry0 - h / 2 - 9, rx0, ry0 + h / 2 + 9, sw=2.5)
        for frac, txt in (numerals or []):
            xm = x0 + span * frac
            ym = self._cy(frac, yl, yr, p)
            self.text(xm, ym - h / 2 - 13, txt, size=19, weight="bold")

    def bracket(self, cx, cy, r, a0, a1, vmin, vmax, major, minor, band=46,
                numeral_values=None, numeral_size=22, redline_from=None,
                value=None, label=None, label_at=None):
        """Acura C-bracket: a partial arc opening inward, with no face, no hub
        and no interior - so the centre zone may overlap its footprint."""
        span = a1 - a0
        outward = 1 if math.cos(math.radians((a0 + a1) / 2)) < 0 else -1

        def ang(v):
            return a0 + span * (v - vmin) / (vmax - vmin)

        if redline_from is not None:
            self.arc(cx, cy, r, ang(redline_from), a1, stroke="#bbb", sw=band)
        if value is not None:
            self.arc(cx, cy, r, a0, ang(value), stroke="#ddd", sw=band)
        self.arc(cx, cy, r + band / 2, a0, a1, sw=2)
        self.arc(cx, cy, r - band / 2, a0, a1, sw=2)
        for a in (a0, a1):                                 # end caps
            ar = math.radians(a)
            self.line(cx + (r - band / 2) * math.cos(ar),
                      cy + (r - band / 2) * math.sin(ar),
                      cx + (r + band / 2) * math.cos(ar),
                      cy + (r + band / 2) * math.sin(ar), sw=2)

        v = vmin
        while v <= vmax + 1e-9:
            a = math.radians(ang(v))
            is_major = abs((v - vmin) / major - round((v - vmin) / major)) < 1e-6
            ln = band * (0.5 if is_major else 0.26)
            self.line(cx + (r - band / 2) * math.cos(a),
                      cy + (r - band / 2) * math.sin(a),
                      cx + (r - band / 2 + ln) * math.cos(a),
                      cy + (r - band / 2 + ln) * math.sin(a),
                      sw=3 if is_major else 1.5)
            v += minor

        rr = r + band / 2 + 12 + numeral_size * 0.55       # numerals OUTSIDE
        for v in (numeral_values if numeral_values is not None
                  else [vmin + i * major
                        for i in range(int((vmax - vmin) / major) + 1)]):
            a = math.radians(ang(v))
            self.text(cx + rr * math.cos(a),
                      cy + rr * math.sin(a) + numeral_size * 0.36,
                      f"{v:g}", size=numeral_size, weight="bold")

        if value is not None:
            a = math.radians(ang(value))
            self.line(cx + (r - band / 2 - 4) * math.cos(a),
                      cy + (r - band / 2 - 4) * math.sin(a),
                      cx + (r + band / 2 + 4) * math.cos(a),
                      cy + (r + band / 2 + 4) * math.sin(a), sw=5)
        if label:
            lx, ly = label_at if label_at else (cx + outward * (r * 0.1), cy)
            self.text(lx, ly, label, size=17, weight="bold", fill="#333", ls=1)

    def thin_vbar(self, x, y, w, h, label, value, fillfrac=0.5):
        """Narrow supply bar pinned against the panel edge - the FL5's
        digital descendant of the FK8's two flanking analogue gauges."""
        self.rect(x, y, w, h, rx=3)
        self.rect(x, y + h * (1 - fillfrac), w, h * fillfrac,
                  fill="#ddd", stroke="none", sw=0)
        self.rect(x, y, w, h, rx=3)
        for i in range(5):
            ty = y + h * i / 4
            self.line(x, ty, x + w, ty, stroke=GUIDE, sw=1)
        self.text(x + w / 2, y - 10, value, size=13, weight="bold", family=MONO)
        self.text(x + w / 2, y + h + 20, label, size=12, weight="bold", ls=0.5)

    def editor(self, s):
        self.text(28, 712, "EDITOR:  " + s, size=12, anchor="start",
                  fill="#777", ls=0.3)


def write(name, svg):
    p = os.path.join(OUT, name)
    with open(p, "w") as f:
        f.write(svg.render())
    print("wrote", p)


# ===================================================================== G
def layout_g():
    s = Svg2("G - Twin Ring with Centre Widgets  (FL5 Civic Type R, Sport)  [V]",
             "Redrawn in round 3 from photographs: tach LEFT, speedo RIGHT 0-200, numerals OUTSIDE the ring, digital speed BETWEEN and above, a configurable widget in each ring centre")

    s.revbar(260, 14, 1400, 28, n=28, lit_ends=4,
             caption="REV STRIP  1400 x 28 - physical LED bar ABOVE the panel on the real car; lights from both ends toward the centre")
    s.arrow(150, 28, 26, "left", "TURN L")
    s.arrow(1770, 28, 26, "right", "TURN R")

    # thin supply bars hard against both panel edges (verified)
    s.thin_vbar(22, 160, 26, 360, "COOLANT", S_COOL, fillfrac=0.58)
    s.thin_vbar(1872, 160, 26, 360, "FUEL", S_FUEL, fillfrac=0.62)

    # LEFT ring = TACHOMETER, numerals OUTSIDE, redline shaded 7-8 (verified)
    s.ring_outside(560, 336, 176, 0, 8, 1, 0.25, numeral_values=list(range(1, 9)),
                   numeral_size=26, redline_from=7, value=3.1, band=18,
                   caption="x1000 r/min", caption_dy=-226)
    s.widget(560, 336, 112, "CONFIGURABLE WIDGET",
             [("BOOST psi", S_BOOST), ("MAP kPa", S_MAP)],
             note="photo: Stopwatch")

    # RIGHT ring = SPEEDOMETER 0-200 in 20s, numerals OUTSIDE (verified)
    s.ring_outside(1360, 336, 176, 0, 200, 20, 5,
                   numeral_values=list(range(0, 201, 20)), numeral_size=24,
                   value=55, band=18, caption="mph", caption_dy=-226)
    s.widget(1360, 336, 112, "CONFIGURABLE WIDGET",
             [("OIL PRESS", S_OIL), ("VOLTS", S_VOLT)],
             note="photo: G-meter target")
    s.text(1360, 578, "SPORT", size=18, weight="bold", fill="#333", ls=3)

    # digital speed BETWEEN the rings and slightly ABOVE them (verified)
    s.digital(960, 250, 320, 150, S_SPD, label=None, sublabel="mph")

    # centre column below it
    s.rect(840, 359, 240, 46, rx=6)
    s.text(960, 391, S_VTEC, size=18, weight="bold", ls=1)
    s.chip(862, 440, 190, 50, "THROTTLE", S_THR)
    s.chip(1058, 440, 190, 50, "SPARE SLOT", "--")
    s.chip(960, 498, 240, 46, "RPM", S_RPM)

    # gear below the tach ring, ambient beside it (verified)
    s.rect(480, 550, 100, 56, rx=8)
    s.text(530, 596, S_GEAR, size=44, weight="bold", family=MONO)
    s.chip(700, 578, 180, 52, "INTAKE AIR", S_IAT)

    s.note(1090, 548, "numerals sit OUTSIDE the tick ring here - the opposite of", anchor="middle", size=12)
    s.note(1090, 566, "the analogue-Honda convention in round 1's rule 4", anchor="middle", size=12)
    s.lamp_row(LAMPS, 393, 638, 150, 46, 14, size=15)
    s.editor("movable/resizable - both ring-centre widgets (this is the six-of-twelve picker made visible), the three centre chips, the two edge bars' assignment.  "
             "structural - the two rings, their shared y, the digital speed between and above them, the lamp band.")
    return s


# ===================================================================== H
def layout_h():
    s = Svg2("H - Curved Bar Tach + Huge Central Gear  (FL5 Civic Type R, +R)  [V]",
             "Redrawn in round 3 from photographs: the bar tach is CURVED, the gear letter is the largest element, and the speed readout is SMALL and top-right - not large")

    s.revbar(260, 12, 1400, 24, n=28, lit_ends=8, caption=None)

    # curved bar tachometer: sweeps up from the left, flattens to the right
    s.curved_seg_bar(140, 1780, 276, 108, 56, n=40, redline_frac=0.875,
                     lit=0.39, numerals=[(i / 8, f"{i}") for i in range(1, 9)])
    s.note(60, 356, "CURVED BAR TACHOMETER", size=12)
    s.note(60, 374, "40 segments of 200 rpm, rising", size=12)
    s.note(60, 392, "from the left, flattening right;", size=12)
    s.note(60, 410, "redline at the right end", size=12)

    # supply bars pinned to the panel edges
    s.thin_vbar(22, 330, 26, 220, "FUEL", S_FUEL, fillfrac=0.62)
    s.thin_vbar(1872, 330, 26, 220, "VOLTS", S_VOLT, fillfrac=0.70)

    s.rect(840, 222, 240, 44, rx=6)
    s.text(960, 253, S_VTEC, size=17, weight="bold", ls=1)

    # the gear letter is the largest thing on the panel (verified)
    s.rect(825, 294, 270, 215, rx=10)
    s.text(960, 472, S_GEAR, size=185, weight="bold", family=MONO)
    s.note(960, 286, "GEAR  -  dead centre, the single biggest element", anchor="middle")
    s.arrow(760, 400, 26, "left", "TURN L")
    s.arrow(1160, 400, 26, "right", "TURN R")

    # speed is SMALL and top-right (round 2 had this badly wrong)
    s.digital(1660, 250, 210, 86, S_SPD, label=None, sublabel="mph", digit=56)
    s.chip(1660, 345, 210, 46, "RPM", S_RPM)
    s.note(1660, 196, "SPEED  -  small, top right", anchor="middle", size=12)

    # lap timer, bottom left (verified)
    s.rect(60, 440, 270, 160, rx=8, stroke=GUIDE, sw=2, dash="8 7")
    s.path("M 100 478 L 110 462 L 120 474 L 130 458 L 140 474 L 150 462 L 160 478 Z", sw=1.5)
    s.note(195, 472, "LAP TIMER", size=11)
    s.text(195, 520, "1:32.45", size=34, weight="bold", family=MONO)
    s.text(100, 552, "Lap 01", size=14, anchor="start", fill="#666")
    s.text(290, 552, "1:34.02", size=18, anchor="end", weight="bold", family=MONO)
    s.note(195, 584, "FRANK has no lap timer - reassign this block", size=10, anchor="middle")

    # six-item data row, bottom centre (verified count = the picker limit)
    items = [("COOLANT", S_COOL), ("OIL PRESS", S_OIL), ("INTAKE AIR", S_IAT),
             ("MAP kPa", S_MAP), ("BOOST psi", S_BOOST), ("THROTTLE", S_THR)]
    s.chip_grid(items, 370, 510, 205, 56, 12, 0, 6)
    s.note(370, 502, "SIX-ITEM DATA ROW  -  the photographed car showed water temp, oil temp, intake temp, ambient, boost in kPa, and one more numeric", size=12)
    s.note(370, 588, "Honda displays boost in kPa, which is FRANK's map_kpa signal shown exactly the way Honda shows it - no conversion needed for this slot", size=12)

    s.lamp_row(LAMPS, 393, 630, 150, 46, 14, size=15)
    s.editor("movable/resizable - all six data-row slots, the lap-timer block (reassign it), the RPM chip.  "
             "structural - the curved bar's full span, the central gear block, the lamp band. The small top-right speed is structural too: enlarging it is what round 2 got wrong.")
    return s


# ===================================================================== I
def layout_i():
    s = Svg2("I - Minimal  (FL5 Comfort / ACC-active)",
             "Lineage: Honda's documented 'Round minimal / Bar minimal' designs and the ACC mode that removes the tachometer and speedometer but keeps a numeric speed readout")

    s.revbar(260, 14, 1400, 28, n=28, lit_ends=0,
             caption="REV STRIP idle - present but dark; in this profile it is the only rev cue below the shift point")
    s.arrow(150, 28, 26, "left", "TURN L")
    s.arrow(1770, 28, 26, "right", "TURN R")

    # hairline rpm strip - all that survives of the tachometer
    s.seg_bar(430, 104, 1060, 18, 40, "", redline_frac=0.875, lit=0.39,
              scale_labels=[(i / 8, f"{i}") for i in range(0, 9, 2)])
    s.text(414, 119, "RPM", size=14, anchor="end", weight="bold")
    s.text(1506, 119, S_RPM, size=16, anchor="start", weight="bold", family=MONO)
    s.note(430, 172, "RPM reduced to an 18 px hairline strip - no ring, no face, no hub. The smallest thing on the panel that is still a scale.", size=12)

    # the two instruments this profile removes
    s.ghost(460, 330, 300, 260, "TACHOMETER RING - hidden")
    s.ghost(1460, 330, 300, 260, "SPEEDOMETER RING - hidden")

    s.digital(960, 310, 560, 212, S_SPD, label="DIGITAL SPEED  (the only instrument this profile keeps at full size)", sublabel="MPH")
    s.rect(885, 460, 150, 112, rx=8)
    s.text(960, 548, S_GEAR, size=88, weight="bold", family=MONO)
    s.note(960, 452, "GEAR", anchor="middle")

    # four supply gauges stay; four performance signals are hidden
    for i, (lb, fr, val) in enumerate([("COOLANT", 0.58, S_COOL), ("OIL PRESS", 0.62, S_OIL)]):
        s.hbar(40, 292 + i * 72, 270, 42, lb, fillfrac=fr, ticks=4, label_w=104, label_size=12)
        s.text(310, 286 + i * 72, val, size=13, anchor="end", weight="bold", family=MONO)
    for i, (lb, fr, val) in enumerate([("FUEL", 0.62, S_FUEL), ("VOLTS", 0.70, S_VOLT)]):
        s.hbar(1610, 292 + i * 72, 270, 42, lb, fillfrac=fr, ticks=4, label_w=104, label_size=12)
        s.text(1880, 286 + i * 72, val, size=13, anchor="end", weight="bold", family=MONO)

    s.ghost(170, 470, 230, 50, "INTAKE AIR - hidden")
    s.ghost(170, 528, 230, 50, "THROTTLE - hidden")
    s.ghost(1750, 470, 230, 50, "MAP - hidden")
    s.ghost(1750, 528, 230, 50, "BOOST - hidden")
    s.rect(840, 586, 240, 44, rx=6, stroke=GUIDE, sw=1.5)
    s.text(960, 616, S_VTEC, size=17, weight="bold", ls=0.8)

    s.lamp_row(LAMPS, 393, 648, 150, 46, 14, size=15)
    s.note(60, 640, "WARNING LAMPS unchanged - the lamp band is the one thing a minimal profile must not thin out", size=12)
    s.editor("movable/resizable - which signals are hidden (the six ghosted boxes), the four supply bars' side assignment.  "
             "structural - the speed readout, the gear block, the lamp band, the rpm hairline's full span.")
    return s


# ===================================================================== J
def layout_j():
    s = Svg2("J - Rings with Side Content Panels  ('Round' gauge design, 11th-gen Civic family)",
             "Lineage: Honda's named 'Round' gauge design - round tach and speedo, a left area and a right area each driven by its own selector wheel, numeric speed centre")

    s.revbar(300, 14, 1320, 26, n=24, lit_ends=4, caption=None)
    s.note(300, 54, "REV STRIP  1320 x 26", size=12)

    # left content panel - engine group (left selector wheel)
    s.rect(40, 126, 340, 448, rx=10, stroke=GUIDE, sw=2, dash="8 7")
    s.note(210, 118, "LEFT AREA  (left wheel)", anchor="middle")
    for i, (lb, val) in enumerate([("COOLANT", S_COOL), ("OIL PRESS", S_OIL),
                                   ("INTAKE AIR", S_IAT)]):
        s.chip(210, 196 + i * 110, 300, 62, lb, val)
    s.note(210, 556, "Honda ships audio/phone here; FRANK ships engine state", anchor="middle", size=11)

    s.dial(610, 352, 190, "x1000 r/min", 0, 8, 1, 0.5,
           needle_at=3.1, redline_from=7, numeral_size=26)
    s.digital(610, 322, 180, 56, S_RPM, digit=38)
    s.note(610, 132, "TACHOMETER  380 dia", anchor="middle")

    s.dial(1310, 352, 190, "MPH", 0, 160, 40, 10, needle_at=55,
           numeral_values=[0, 40, 80, 120, 160], numeral_size=26)
    s.note(1310, 132, "SPEEDOMETER  380 dia  -  numbered every 40 mph so the", anchor="middle")
    s.note(1310, 150, "numerals stay above the 7.5 mm comfort floor", anchor="middle")

    # centre column
    s.arrow(840, 100, 24, "left", "TURN L")
    s.arrow(1080, 100, 24, "right", "TURN R")
    s.digital(960, 206, 236, 100, S_SPD, sublabel="MPH")
    s.rect(890, 296, 140, 112, rx=8)
    s.text(960, 384, S_GEAR, size=88, weight="bold", family=MONO)
    s.rect(850, 424, 220, 46, rx=6)
    s.text(960, 455, S_VTEC, size=18, weight="bold", ls=1)
    s.note(960, 496, "centre = numeric speed + state", anchor="middle", size=12)
    s.note(960, 514, "(Honda's own centre-area content)", anchor="middle", size=12)

    # right content panel - supply + forced induction (right selector wheel)
    s.rect(1540, 126, 340, 448, rx=10, stroke=GUIDE, sw=2, dash="8 7")
    s.note(1710, 118, "RIGHT AREA  (right wheel)", anchor="middle")
    for i, (lb, val) in enumerate([("FUEL", S_FUEL), ("VOLTS", S_VOLT),
                                   ("BOOST psi", S_BOOST), ("MAP", S_MAP),
                                   ("THROTTLE", S_THR)]):
        s.chip(1710, 170 + i * 82, 300, 58, lb, val)
    s.note(1710, 556, "Honda's right area is a hide/show list; greyed items cannot be removed", anchor="middle", size=11)

    s.lamp_row(LAMPS, 393, 630, 150, 46, 14, size=15)
    s.editor("movable/resizable - everything inside the two side panels (content, order, count), the ring diameters within 340-400 px.  "
             "structural - the four-column skeleton (panel / ring / centre / ring / panel) and the centre numeric speed.")
    return s


# ===================================================================== K
def layout_k():
    s = Svg2("K - Curved Top Bar  ('Bar' gauge design, 11th-gen Civic family)  [V]",
             "Redrawn in round 3 from photographs. Round 2 drew the bars as VERTICAL EDGE COLUMNS from inference; that was wrong. The bar is horizontal, curved, and spans the top.")

    s.revbar(300, 12, 1320, 24, n=24, lit_ends=4, caption=None)

    # same curved top bar as the +R design - Bar and +R share one skeleton
    s.curved_seg_bar(140, 1780, 262, 100, 52, n=40, redline_frac=0.875,
                     lit=0.39, numerals=[(i / 8, f"{i}") for i in range(1, 9)])
    s.note(60, 330, "CURVED BAR TACHOMETER spanning", size=12)
    s.note(60, 348, "the top edge, numbered 1-8,", size=12)
    s.note(60, 366, "redline at the right end.", size=12)
    s.note(60, 384, "Structurally the same bar as", size=12)
    s.note(60, 402, "layout H's +R design.", size=12)

    s.thin_vbar(22, 330, 26, 230, "COOLANT", S_COOL, fillfrac=0.58)
    s.thin_vbar(1872, 330, 26, 230, "FUEL", S_FUEL, fillfrac=0.62)

    # speed stays prominent - this is the road design, not the track one
    s.digital(540, 380, 380, 160, S_SPD, label=None, sublabel="mph")
    s.chip(540, 520, 240, 46, "RPM", S_RPM)

    s.rect(855, 310, 210, 170, rx=10)
    s.text(960, 448, S_GEAR, size=150, weight="bold", family=MONO)
    s.note(960, 302, "GEAR  -  large and central, as in +R", anchor="middle")
    s.arrow(790, 395, 24, "left", "TURN L")
    s.arrow(1130, 395, 24, "right", "TURN R")
    s.rect(840, 497, 240, 46, rx=6)
    s.text(960, 529, S_VTEC, size=18, weight="bold", ls=1)

    # data below and to the right - the verified skeleton
    s.chip_grid([("OIL PRESS", S_OIL), ("INTAKE AIR", S_IAT),
                 ("VOLTS", S_VOLT), ("THROTTLE", S_THR),
                 ("MAP kPa", S_MAP), ("BOOST psi", S_BOOST)],
                1280, 300, 250, 56, 16, 16, 2)
    s.note(1280, 292, "DATA BLOCK  below and to the right", size=12)

    s.lamp_row(LAMPS, 393, 610, 150, 46, 14, size=15)
    s.editor("movable/resizable - all six data-block slots, the RPM chip, the two edge bars' assignment.  "
             "structural - the curved top bar, the central gear block, the lamp band.")
    return s


# ===================================================================== L
def layout_l():
    s = Svg2("L - Central Tach with a Swap Slot  (Acura Precision Cockpit)",
             "Lineage: Acura TLX/MDX - one tachometer plus a second instrument slot holding a Turbo Meter (boost, peak + current in Sport+) or a Power Monitor")

    s.revbar(360, 14, 1200, 26, n=22, lit_ends=4, caption=None)
    s.note(360, 54, "SHIFT / REV STRIP  1200 x 26", size=12)
    s.arrow(500, 92, 26, "left", "TURN L")
    s.arrow(1460, 92, 26, "right", "TURN R")

    # left area
    s.rect(40, 150, 380, 404, rx=10, stroke=GUIDE, sw=2, dash="8 7")
    s.note(230, 142, "LEFT AREA  (mode + media on an Acura)", anchor="middle")
    for i, (lb, val) in enumerate([("COOLANT", S_COOL), ("OIL PRESS", S_OIL),
                                   ("INTAKE AIR", S_IAT)]):
        s.chip(230, 204 + i * 94, 340, 62, lb, val)
    s.rect(80, 476, 300, 46, rx=6)
    s.text(230, 507, S_VTEC, size=18, weight="bold", ls=1)

    # main tachometer with speed and gear inside it
    s.note(760, 122, "TACHOMETER  424 dia  -  speed and gear inside the ring", anchor="middle")
    s.dial(760, 358, 212, "x1000 r/min", 0, 8, 1, 0.25,
           needle_at=3.1, redline_from=7, numeral_size=27)
    s.digital(760, 306, 250, 88, S_SPD, sublabel="MPH")
    s.rect(700, 390, 120, 84, rx=8)
    s.text(760, 454, S_GEAR, size=64, weight="bold", family=MONO)
    s.chip(760, 598, 230, 48, "RPM", S_RPM)

    # the swap slot
    s.dial(1230, 358, 166, "BOOST psi", -10, 25, 5, 1.25, a0=140, a1=400,
           needle_at=-8.9, numeral_values=[-10, 0, 10, 20], numeral_size=21)
    s.circle(1230, 358, 182, stroke=GUIDE, sw=2, dash="9 8")
    s.note(1230, 140, "SWAP SLOT  364 dia", anchor="middle")
    s.note(1230, 562, "holds BOOST / power monitor / blank", anchor="middle", size=12)
    s.note(1230, 580, "Acura's Turbo Meter shows peak + current in Sport+;", anchor="middle", size=11)
    s.note(1230, 596, "the peak marker is the dashed tick at the rim", anchor="middle", size=11)
    ap = math.radians(140 + 260 * (6.0 + 10) / 35)
    s.line(1230 + 150 * math.cos(ap), 358 + 150 * math.sin(ap),
           1230 + 176 * math.cos(ap), 358 + 176 * math.sin(ap), sw=3, dash="3 3")

    # right area
    s.rect(1500, 150, 380, 404, rx=10, stroke=GUIDE, sw=2, dash="8 7")
    s.note(1690, 142, "RIGHT AREA  (cycled by the right wheel)", anchor="middle")
    for i, (lb, val) in enumerate([("FUEL", S_FUEL), ("VOLTS", S_VOLT),
                                   ("MAP", S_MAP), ("THROTTLE", S_THR)]):
        s.chip(1690, 204 + i * 92, 340, 62, lb, val)

    s.lamp_row(LAMPS, 393, 648, 150, 46, 14, size=15)
    s.editor("movable/resizable - the swap slot's contents (this is the whole point of the layout), both side panels, the RPM readout.  "
             "structural - the tachometer's position and dominance, the swap slot's centre, the lamp band.")
    return s


# ===================================================================== M
def layout_m():
    s = Svg2("M - Track Minimal  (FK8 Civic Type R 'rev indicator and lap time only')",
             "Lineage: Honda's FK8 factbook - on track the tachometer can be replaced by a rev indicator and lap time alone. What is not shift timing is demoted, not deleted.")

    s.revbar(260, 12, 1400, 24, n=28, lit_ends=8, caption=None)

    bx, by, bw, bh = 80, 76, 1760, 140
    s.seg_bar(bx, by, bw, bh, 40, "", redline_frac=0.875, lit=0.39,
              scale_labels=[(i / 8, f"{i}") for i in range(9)])
    s.note(bx, 258, "REV INDICATOR  1760 x 140  -  40 segments of 200 rpm at 44 px (6.7 mm) each, the largest readable rev scale this panel can carry", size=13)
    s.line(bx + bw * 0.80, by - 12, bx + bw * 0.80, by + bh + 12, sw=2, dash="6 5")
    s.note(bx + bw * 0.80, by - 20, "flash 6400", anchor="middle", size=12)
    s.note(bx + bw * 0.875, by - 20, "solid 7000", anchor="start", size=12)

    s.rect(760, 300, 400, 54, rx=6)
    s.text(960, 338, S_VTEC, size=24, weight="bold", ls=2)

    s.digital(430, 420, 340, 130, S_SPD, label="SPEED  mph", sublabel=None)
    s.hbar(270, 512, 320, 40, "THROTTLE", fillfrac=0.18, ticks=4, label_w=112, label_size=13)
    s.text(590, 504, S_THR, size=14, anchor="end", weight="bold", family=MONO)

    s.rect(810, 376, 300, 190, rx=10)
    s.text(960, 530, S_GEAR, size=168, weight="bold", family=MONO)
    s.note(960, 370, "GEAR  -  the one thing a track profile makes bigger", anchor="middle")

    s.digital(1490, 420, 340, 130, S_RPM, label="RPM", sublabel=None)
    s.hbar(1330, 512, 320, 40, "BOOST", fillfrac=0.30, ticks=4, label_w=112, label_size=13)
    s.text(1650, 504, S_BOOST + " psi", size=14, anchor="end", weight="bold", family=MONO)
    s.arrow(150, 420, 28, "left", "TURN L")
    s.arrow(1770, 420, 28, "right", "TURN R")

    # demoted strip: still present, still able to go amber at a limit
    items = [("COOLANT", S_COOL), ("OIL PRESS", S_OIL), ("INTAKE AIR", S_IAT),
             ("MAP", S_MAP), ("FUEL", S_FUEL), ("VOLTS", S_VOLT)]
    s.chip_grid(items, 360, 584, 190, 44, 12, 0, 6)
    s.note(360, 578, "LIMITS STRIP  6 x (190 x 44) - demoted to one line each, but each carries a settable limit and turns amber when it is reached", size=12)

    s.lamp_row(LAMPS, 393, 650, 150, 46, 14, size=15)
    s.editor("movable/resizable - the limits strip (content and order), speed/RPM/throttle/boost blocks either side of the gear.  "
             "structural - the rev indicator's full width and height, the gear block's centre, the lamp band. Strip any of those three and this stops being a track profile.")
    return s


# ===================================================================== N
def layout_n():
    s = Svg2("N - 1983 Accord LCD Digital Meter",
             "Lineage: Honda's 1983 Accord/Vigor colour-LCD meter - 1 km/h speed steps, a bar tach whose segment width halves in top gear, fixed-quantity fuel segments, pointer meters")

    s.rect(760, 12, 400, 26, rx=4)
    for i in range(1, 10):
        s.line(760 + 400 * i / 10, 12, 760 + 400 * i / 10, 38, stroke=GUIDE, sw=1)
    s.note(60, 32, "SHIFT LIGHT  400 x 26", size=12)

    bx, by, bw, bh = 120, 58, 1680, 80
    s.seg_bar(bx, by, bw, bh, 40, "", redline_frac=0.875, lit=0.39,
              scale_labels=[(i / 8, f"{i}") for i in range(9)])
    s.line(bx + bw * 0.5, by - 10, bx + bw * 0.5, by + bh + 34, sw=2, dash="6 5")
    s.note(bx, 178, "BAR TACHOMETER  1680 x 80  -  40 segments of 200 rpm", size=13)
    s.note(bx, 198, "1983 behaviour: segment width HALVES above the dashed line in top gear,", size=12)
    s.note(bx, 216, "so the same rpm change reads as half the movement - an economy cue in the scale", size=12)

    s.pointer_meter(80, 212, 400, 108, "OIL PRESSURE", 0.52,
                    note="needle lies flat at zero, rises, sits straight up at normal")
    s.pointer_meter(80, 356, 400, 108, "COOLANT", 0.47,
                    note="same device - deviation from vertical is the signal")

    s.digital(960, 296, 520, 184, S_SPD, label="DIGITAL SPEED  -  1 mph steps (Honda specified 1 km/h)", sublabel="MPH")

    s.seg_bar(1440, 236, 400, 56, 16, "FUEL  -  1 segment = 1 gallon (Honda used 5 litres)",
              lit=0.62, label_pos="above", label_size=13)
    s.hbar(1440, 334, 400, 46, "VOLTS", fillfrac=0.70, ticks=4, label_w=104, label_size=13)
    s.text(1840, 328, S_VOLT, size=14, anchor="end", weight="bold", family=MONO)

    s.rect(706, 418, 150, 112, rx=8)
    s.text(781, 506, S_GEAR, size=88, weight="bold", family=MONO)
    s.note(781, 410, "GEAR", anchor="middle")
    s.rect(1046, 418, 230, 48, rx=6)
    s.text(1161, 450, S_VTEC, size=19, weight="bold", ls=1)
    s.digital(1161, 500, 230, 60, S_RPM, sublabel="RPM", digit=40)

    s.chip_grid([("INTAKE AIR", S_IAT), ("MAP", S_MAP),
                 ("BOOST psi", S_BOOST), ("THROTTLE", S_THR)],
                560, 556, 190, 50, 14, 0, 4)
    s.arrow(560, 300, 26, "left", "TURN L")
    s.arrow(1360, 300, 26, "right", "TURN R")

    s.lamp_row(LAMPS, 393, 644, 150, 46, 14, size=15)
    s.editor("movable/resizable - the four bottom chips, the fuel/volts stack, the VTEC and RPM blocks.  "
             "structural - the bar tach across the top, the centre speed readout, and the two pointer meters (their meaning depends on being read as a pair).")
    return s


# ===================================================================== O
def layout_o():
    s = Svg2("O - C-Bracket  (Acura TLX Type S Virtual Cockpit)  [V]",
             "Two partial arcs opening inward, framing a large central zone. Tell-tales along the very top edge. The second independent answer to a short, wide panel.")

    # tell-tales along the very top edge (verified)
    s.lamp_row(LAMPS, 399, 10, 150, 40, 12, size=13)
    s.note(60, 36, "TELL-TALES along the", size=11)
    s.note(60, 52, "very top edge (verified)", size=11)

    # LEFT C-bracket = tachometer, redline shaded at the TOP of the sweep
    s.bracket(370, 382, 277, 80, 280, 0, 8, 1, 0.25, band=46,
              numeral_values=list(range(0, 9)), numeral_size=22,
              redline_from=7, value=3.1, label="x1000 r/min",
              label_at=(276, 300))

    # RIGHT C-bracket = speedometer, mirrored, value rising to the top
    s.bracket(1550, 382, 277, 100, -100, 0, 200, 20, 5, band=46,
              numeral_values=list(range(0, 201, 20)), numeral_size=20,
              value=55, label="mph", label_at=(1644, 300))

    # central information zone - on the Acura this is the vehicle monitor
    s.rect(430, 70, 1060, 596, rx=12, stroke=GUIDE, sw=2, dash="9 8")
    s.note(960, 62, "CENTRAL INFORMATION ZONE  1060 x 596  -  on the Acura, an animated vehicle monitor; here, everything the brackets do not carry", anchor="middle", size=12)

    s.digital(960, 150, 360, 130, S_SPD, label=None, sublabel="mph")
    s.arrow(700, 150, 26, "left", "TURN L")
    s.arrow(1220, 150, 26, "right", "TURN R")

    s.rect(885, 250, 150, 120, rx=8)
    s.text(960, 346, S_GEAR, size=92, weight="bold", family=MONO)
    s.rect(840, 385, 240, 46, rx=6)
    s.text(960, 417, S_VTEC, size=18, weight="bold", ls=1)

    s.chip_grid([("COOLANT", S_COOL), ("OIL PRESS", S_OIL),
                 ("FUEL", S_FUEL), ("VOLTS", S_VOLT),
                 ("INTAKE AIR", S_IAT), ("THROTTLE", S_THR),
                 ("MAP kPa", S_MAP), ("BOOST psi", S_BOOST)],
                536, 444, 200, 54, 16, 16, 4)

    s.chip_grid([("ODOMETER", "148321"), ("TRIP A", "214.6"),
                 ("PROFILE", "SPORT"), ("RPM", S_RPM)],
                556, 596, 190, 44, 16, 0, 4)

    s.note(960, 662, "BRACKET 600 px dia (91.4 mm), band only 46 px thick, interior shared with the centre zone.", anchor="middle", size=11)
    s.note(960, 678, "Layout A's full dial: 496 px (75.6 mm) plus 496 x 496 px nothing else may enter.  Arithmetic in the report.", anchor="middle", size=11)

    s.editor("movable/resizable - all eight centre chips and the four bottom readouts; the centre zone is one large free rectangle.  "
             "structural - the two brackets, the top tell-tale row, the digital speed. The brackets cannot be narrowed without losing scale length.")
    return s


if __name__ == "__main__":
    write("G-fl5-twin-ring-sport.svg", layout_g())
    write("H-fl5-plus-r-bar-tach.svg", layout_h())
    write("I-fl5-comfort-minimal.svg", layout_i())
    write("J-round-gauge-side-panels.svg", layout_j())
    # renamed in round 3: the "edge columns" premise was inference and was wrong
    write("K-bar-gauge-curved-top.svg", layout_k())
    write("L-acura-swap-slot.svg", layout_l())
    write("M-track-minimal.svg", layout_m())
    write("N-1983-accord-lcd.svg", layout_n())
    write("O-acura-c-bracket.svg", layout_o())
