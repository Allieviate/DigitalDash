#!/usr/bin/env python3
"""
The two FL5-derived views for FRANK, drawn at true panel size.

These are two selectable profiles, not two versions of one thing -
which is what the car itself does: a twin-ring view for the road and a
bar-tach view for the track, same hardware, different arrangement.

Drawn from the reference photographs:

  twin ring   numerals INSIDE on a coloured annulus, ticks outside them
              at the rim, thin yellow needle, thick red redline arc on
              the band's inner edge. Left ring centre is media, right
              ring centre is the trip computer. Big digital speed at
              top centre.

  bar tach    swept bar rising from the lower left into a flat top rail,
              ticks hanging below it, honeycomb redline block 7-8, a
              yellow wedge filling from the left. Large gear in a red
              bloom. Speed small, top right. Lower zone in three:
              media left, ECU grid centre, trip computer right.

Where FRANK has no source for a field it is drawn as dashes. That is
not a placeholder - it is what the factory cluster does for oil temp
when no sender is fitted, and it is the rule this project already
holds: a gauge reading a default is worse than a gauge reading nothing.

The red bloom is a radial gradient, not filter: blur(). Same reason the
boot screen's glows were rewritten - blur is the one thing the Pi's GPU
is genuinely bad at, and a gradient gives the same picture for free.
"""
import math

W, H = 1920, 720

BG = "#04050a"
RIM = "#d8d8e0"
TICK = "#c8c8d2"
TICK_DIM = "#8a8a96"
NEEDLE = "#f2e24c"
REDLINE = "#e11d2a"
WHITE = "#f6f6f8"
VALUE = "#e8e8ec"
LABEL = "#8e8e9c"
DIM = "#5a5a68"
AMBER = "#F59E0B"
GREEN = "#36d07a"
LAMP_OFF = "#23232a"

BAND_SPORT = "#3d0b12"
BAND_COMFORT = "#0c1430"

SANS = "DejaVu Sans, Helvetica, Arial, sans-serif"
MONO = "DejaVu Sans Mono, Menlo, Consolas, monospace"

DASH = "- - - -"       # no source for this field yet, as the car does


def pt(cx, cy, r, ang):
    t = math.radians(ang)
    return cx + r * math.sin(t), cy - r * math.cos(t)


def arc(cx, cy, r, a0, a1):
    x0, y0 = pt(cx, cy, r, a0)
    x1, y1 = pt(cx, cy, r, a1)
    large = 1 if abs(a1 - a0) > 180 else 0
    return f'M {x0:.2f} {y0:.2f} A {r} {r} 0 {large} {1 if a1 > a0 else 0} {x1:.2f} {y1:.2f}'


def txt(x, y, s, size, fill, fam=SANS, w="normal", anchor="middle",
        sp=None, op=None):
    e = ""
    if sp is not None:
        e += f' letter-spacing="{sp}"'
    if op is not None:
        e += f' opacity="{op}"'
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-family="{fam}" font-size="{size}" '
            f'font-weight="{w}" fill="{fill}" text-anchor="{anchor}"{e}>{s}</text>')


def defs():
    return f'''<defs>
  <radialGradient id="bloom" cx="50%" cy="50%" r="50%">
    <stop offset="0%"   stop-color="#ff2010" stop-opacity="0.95"/>
    <stop offset="22%"  stop-color="#e81408" stop-opacity="0.70"/>
    <stop offset="48%"  stop-color="#a60c06" stop-opacity="0.32"/>
    <stop offset="74%"  stop-color="#5c0603" stop-opacity="0.10"/>
    <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="dialface" cx="50%" cy="38%" r="62%">
    <stop offset="0%"   stop-color="#121420"/>
    <stop offset="70%"  stop-color="#080a12"/>
    <stop offset="100%" stop-color="#04050a"/>
  </radialGradient>
  <linearGradient id="railgrad" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%"   stop-color="#cfd3e0"/>
    <stop offset="35%"  stop-color="#e8e9f0"/>
    <stop offset="100%" stop-color="#ffffff"/>
  </linearGradient>
  <linearGradient id="revfill" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%"   stop-color="#f2e24c"/>
    <stop offset="60%"  stop-color="#ffb020"/>
    <stop offset="100%" stop-color="#ff5a1a"/>
  </linearGradient>
  <pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse">
    <circle cx="1.6" cy="1.6" r="0.9" fill="#141a2e"/>
  </pattern>
  <pattern id="hex" width="9" height="8" patternUnits="userSpaceOnUse">
    <circle cx="2.2" cy="2" r="1.8" fill="#ff2a1a"/>
    <circle cx="6.7" cy="6" r="1.8" fill="#ff2a1a"/>
  </pattern>
</defs>'''


# ---------------------------------------------------------------- chrome
def edge_gauges(coolant_frac, fuel_frac):
    """Coolant far left, fuel far right.

    On the real car these sit on the bezel either side of the LCD.
    FRANK has one screen, so they go at the panel edges - which also
    puts the dead ground at the far left and right to work.
    """
    o = []
    for x, top_lab, bot_lab, frac, warn in (
            (74, "H", "C", coolant_frac, coolant_frac > 0.82),
            (1846, "F", "E", fuel_frac, fuel_frac < 0.15)):
        y0, y1, n = 236, 476, 12
        seg_h = (y1 - y0) / n - 5
        o.append(txt(x, y0 - 14, top_lab, 17, DIM, w="bold"))
        o.append(txt(x, y1 + 26, bot_lab, 17, DIM, w="bold"))
        lit = int(round(frac * n))
        for i in range(n):
            yy = y1 - (i + 1) * (seg_h + 5) + 5
            on = i < lit
            col = (REDLINE if warn else WHITE) if on else "#1b1b22"
            o.append(f'<rect x="{x - 13}" y="{yy:.1f}" width="26" '
                     f'height="{seg_h:.1f}" rx="2" fill="{col}"/>')
    return "\n".join(o)


def shift_lights(rpm, from_rpm=4200, redline=7000, y=18):
    """The FL5's shift lights are hardwired above the glass. FRANK has
    one surface, so they live along its top edge instead."""
    o, n = [], 14
    x0, span = 960 - 430, 860
    seg_w = span / n - 6
    frac = max(0.0, min(1.0, (rpm - from_rpm) / float(redline - from_rpm)))
    lit = int(round(frac * n))
    for i in range(n):
        x = x0 + i * (seg_w + 6)
        p = i / (n - 1)
        col = "#1a1a20"
        if i < lit:
            col = GREEN if p < 0.5 else (AMBER if p < 0.8 else REDLINE)
        o.append(f'<rect x="{x:.1f}" y="{y}" width="{seg_w:.1f}" height="11" '
                 f'rx="3" fill="{col}"/>')
    return "\n".join(o)


def lamp(x, y, kind, col):
    g = f'<g stroke="{col}" fill="none" stroke-width="2.3" transform="translate({x - 15},{y - 11})">'
    paths = {
        "mil": '<path d="M4 7h5V3h7v4h4l3-3v5h3v6h-3v5l-3-3h-4v4H9v-4H4a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3z"/>',
        "oil": '<path d="M2 14h14l5-4h4v4h-4"/><path d="M2 14v4a3 3 0 0 0 3 3h11a4 4 0 0 0 4-4v-3"/>',
        "temp": '<path d="M13 3a3 3 0 0 1 3 3v9a5 5 0 1 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M1 21q3-3 6 0M19 21q3-3 6 0"/>',
        "batt": '<rect x="2" y="5" width="26" height="16" rx="2"/><path d="M8 2h5v3M19 2h5v3"/><path d="M7 13h6M10 10v6M18 13h6"/>',
        "brake": '<circle cx="15" cy="12" r="8"/><path d="M3 4q-3 8 0 16M27 4q3 8 0 16"/><path d="M15 7v6" stroke-width="3"/>',
        "abs": '<circle cx="15" cy="12" r="8.5"/><path d="M3 4q-3 8 0 16M27 4q3 8 0 16"/>',
        "airbag": '<circle cx="8" cy="5" r="3.4"/><path d="M3 21v-6a5 5 0 0 1 5-5h3"/><path d="M13 21h12"/><circle cx="22" cy="13" r="5"/>',
        "ecu": '<rect x="6" y="5" width="18" height="14" rx="2"/><path d="M2 9h4M2 15h4M24 9h4M24 15h4"/><path d="M11 12h8"/>',
    }
    out = g + paths[kind] + '</g>'
    if kind == "abs":
        out += txt(x, y + 5, "ABS", 10, col, w="bold")
    if kind == "brake":
        out += f'<circle cx="{x}" cy="{y + 6}" r="1.4" fill="{col}"/>'
    return out


def tell_tales(y, sim):
    kinds = ["mil", "oil", "temp", "batt", "brake", "abs", "airbag", "ecu"]
    pitch, badge = 86, (58 if sim else 0)
    x0 = 960 - (pitch * (len(kinds) - 1) + badge) / 2
    o = []
    for i, k in enumerate(kinds):
        col = AMBER if (k == "ecu" and sim) else LAMP_OFF
        o.append(lamp(x0 + i * pitch, y, k, col))
    if sim:
        o.append(txt(x0 + pitch * (len(kinds) - 1) + 28, y + 6, "SIM", 17,
                     AMBER, w="bold", sp=2, anchor="start"))
    return "\n".join(o)


def trip_block(cx, cy, s, w=270):
    """Range / avg fuel / economy bar / odometer. Dashes where FRANK has
    no source yet: all of these need fuel flow or a persisted distance,
    and neither exists."""
    o = [txt(cx - w / 2, cy - 30, "Range", 17, LABEL, anchor="start"),
         txt(cx + w / 2, cy - 30, s.get("range") or DASH, 19, VALUE,
             fam=MONO, anchor="end"),
         txt(cx - w / 2, cy - 4, "Avg. fuel", 17, LABEL, anchor="start"),
         txt(cx + w / 2, cy - 4, s.get("avg") or DASH, 19, VALUE,
             fam=MONO, anchor="end")]
    by = cy + 14
    o.append(f'<rect x="{cx - w / 2}" y="{by}" width="{w}" height="9" rx="4" fill="#15161d"/>')
    o.append(txt(cx - w / 2, by + 30, "0", 13, DIM, anchor="start"))
    o.append(txt(cx, by + 30, "45", 13, DIM))
    o.append(txt(cx + w / 2, by + 30, "90", 13, DIM, anchor="end"))
    o.append(txt(cx - w / 2, cy + 68, "Odometer", 17, LABEL, anchor="start"))
    o.append(txt(cx + w / 2, cy + 68, s.get("odo") or DASH, 19, VALUE,
                 fam=MONO, anchor="end"))
    return "\n".join(o)


def media_block(cx, cy, s, compact=False):
    """Album art, track, artist, clock. Arrives over CarPlay / Android
    Auto, which is planned and not built - so it draws its empty state,
    the way the car does when no phone is paired."""
    o = []
    if s.get("media"):
        art, t1, t2 = s["media"]
        o.append(f'<rect x="{cx - 86}" y="{cy - 34}" width="52" height="52" rx="6" fill="{art}"/>')
        o.append(txt(cx - 22, cy - 10, t1, 19, VALUE, anchor="start", w="bold"))
        o.append(txt(cx - 22, cy + 12, t2, 16, LABEL, anchor="start"))
    else:
        o.append(f'<rect x="{cx - 15}" y="{cy - 40}" width="30" height="46" rx="4" '
                 f'fill="none" stroke="{DIM}" stroke-width="2.2"/>')
        o.append(f'<line x1="{cx - 6}" y1="{cy - 1}" x2="{cx + 6}" y2="{cy - 1}" '
                 f'stroke="{DIM}" stroke-width="2.2"/>')
        o.append(txt(cx, cy + 32, "No device connected", 18, LABEL))
    if not compact:
        o.append(txt(cx, cy + (62 if not s.get("media") else 52), s["clock"],
                     22, VALUE, fam=MONO))
    return "\n".join(o)


# ------------------------------------------------------------ twin ring
A0, A1 = -128.0, 128.0


def dial(cx, cy, R, vmax, value, major, minor, fmt, div,
         band, redline_from=None):
    o = [f'<circle cx="{cx}" cy="{cy}" r="{R - 4}" fill="url(#dialface)"/>']

    # Outer rim.
    o.append(f'<path d="{arc(cx, cy, R, A0, A1)}" fill="none" stroke="{RIM}" '
             f'stroke-width="2.5" opacity="0.85"/>')

    # The coloured annulus the numerals sit on.
    o.append(f'<path d="{arc(cx, cy, R - 46, A0, A1)}" fill="none" '
             f'stroke="{band}" stroke-width="54"/>')

    # Ticks, outboard of the numerals, hanging in from the rim.
    steps = int(round(vmax / minor))
    for i in range(steps + 1):
        v = i * minor
        a = A0 + (A1 - A0) * v / vmax
        is_major = abs(v / major - round(v / major)) < 1e-6
        x0, y0 = pt(cx, cy, R - 5, a)
        x1, y1 = pt(cx, cy, R - (19 if is_major else 13), a)
        o.append(f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" '
                 f'stroke="{TICK if is_major else TICK_DIM}" '
                 f'stroke-width="{3 if is_major else 1.6}"/>')
        if is_major:
            nx, ny = pt(cx, cy, R - 46, a)
            o.append(txt(nx, ny + 10, fmt.format(v / div), 28, WHITE,
                         fam=SANS, w="bold"))

    # Redline, on the band's inner edge.
    if redline_from is not None:
        a_r = A0 + (A1 - A0) * redline_from / vmax
        o.append(f'<path d="{arc(cx, cy, R - 70, a_r, A1)}" fill="none" '
                 f'stroke="{REDLINE}" stroke-width="11" stroke-linecap="round"/>')

    # Needle.
    a_n = A0 + (A1 - A0) * max(0.0, min(1.0, value / vmax))
    xi, yi = pt(cx, cy, 58, a_n)
    xo, yo = pt(cx, cy, R - 78, a_n)
    o.append(f'<line x1="{xi:.1f}" y1="{yi:.1f}" x2="{xo:.1f}" y2="{yo:.1f}" '
             f'stroke="{NEEDLE}" stroke-width="5" stroke-linecap="round"/>')
    return "\n".join(o)


def build_twin_ring(s):
    band = BAND_SPORT if s["mode"] == "SPORT" else BAND_COMFORT
    R, CY = 228, 398
    LX, RX = 452, 1468
    o = [f'<?xml version="1.0" encoding="UTF-8"?>',
         f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
         defs(), f'<rect width="{W}" height="{H}" fill="{BG}"/>']

    # Centre texture, the way the car fills the space between the rings.
    o.append(f'<rect x="706" y="276" width="508" height="300" fill="url(#dots)" opacity="0.9"/>')

    o.append(shift_lights(s["rpm"]))
    o.append(tell_tales(62, s["sim"]))
    o.append(edge_gauges(s["coolant_frac"], s["fuel_frac"]))

    o.append(dial(LX, CY, R, 8000, s["rpm"], 1000, 250, "{:.0f}", 1000,
                  band, redline_from=7000))
    o.append(txt(LX - 142, CY + 172, "x1000", 14, DIM, anchor="start"))
    o.append(txt(LX - 142, CY + 188, "r/min", 14, DIM, anchor="start"))

    o.append(dial(RX, CY, R, 160, s["mph"], 40, 10, "{:.0f}", 1, band))
    o.append(txt(RX + 142, CY + 180, "mph", 14, DIM, anchor="end"))

    o.append(media_block(LX, CY - 6, s))
    o.append(trip_block(RX, CY - 4, s, w=210))

    # Digital speed, top centre between the rings.
    o.append(txt(938, 244, f'{s["mph"]}', 92, WHITE, fam=SANS, w="bold"))
    o.append(txt(1010, 244, s["speed_unit"], 24, LABEL, anchor="start"))

    # Turn arrows flank it, as they do on the car.
    for x, flip in ((812, False), (1108, True)):
        d = -1 if flip else 1
        o.append(f'<path d="M {x} {210} l {-16 * d} 13 l {16 * d} 13 v-7 h{14 * d} '
                 f'v-12 h{-14 * d} z" fill="{LAMP_OFF}"/>')

    # The FL5 puts a camera-fed road graphic here. FRANK has no cameras,
    # so the gear takes the space - which is where it was wanted anyway.
    o.append(f'<ellipse cx="960" cy="432" rx="196" ry="104" fill="url(#bloom)" opacity="0.55"/>')
    o.append(txt(960, 484, s["gear"], 132, WHITE, fam=SANS, w="bold"))

    o.append(txt(960, 614, s["mode"], 20, VALUE, sp=5, w="bold"))
    o.append(txt(960, 650, s["clock_c"], 17, DIM, fam=MONO))
    o.append('</svg>')
    return "\n".join(o)


# ------------------------------------------------------------- bar tach
def tach_path_point(t):
    """Position along the swept tach for fraction t of full scale.

    The first fifth climbs out of the lower left on a curve, the rest
    runs flat across the top - the shape the bar makes on the car.
    """
    x0, y0 = 286, 352
    cx_, cy_ = 452, 206
    x1, y1 = 596, 206
    x2 = 1362
    knee = 0.20
    if t <= knee:
        u = t / knee
        mx = (1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx_ + u ** 2 * x1
        my = (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cy_ + u ** 2 * y1
        return mx, my
    u = (t - knee) / (1 - knee)
    return x1 + (x2 - x1) * u, y1


def tach_rail(dy=0, n=160):
    pts = []
    for i in range(n + 1):
        x, y = tach_path_point(i / n)
        pts.append(f'{x:.1f},{y + dy:.1f}')
    return "M " + " L ".join(pts)


def build_bar_tach(s):
    o = [f'<?xml version="1.0" encoding="UTF-8"?>',
         f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
         defs(), f'<rect width="{W}" height="{H}" fill="{BG}"/>']

    o.append(shift_lights(s["rpm"], y=14))
    o.append(edge_gauges(s["coolant_frac"], s["fuel_frac"]))

    # Texture across the lower zone.
    o.append(f'<rect x="250" y="404" width="1420" height="286" fill="url(#dots)" opacity="0.45"/>')

    # The rail, and the ticks hanging below it.
    o.append(f'<path d="{tach_rail(-16)}" fill="none" stroke="url(#railgrad)" '
             f'stroke-width="7" stroke-linecap="round"/>')
    for i in range(33):
        v = i * 250
        t = v / 8000
        x, y = tach_path_point(t)
        major = v % 1000 == 0
        o.append(f'<line x1="{x:.1f}" y1="{y - 12:.1f}" x2="{x:.1f}" '
                 f'y2="{y - (1 if major else 5):.1f}" '
                 f'stroke="{TICK if major else TICK_DIM}" '
                 f'stroke-width="{2.6 if major else 1.4}"/>')
        if major:
            o.append(txt(x, y + 26, f'{v // 1000}', 28, WHITE, w="bold"))

    # Redline block, 7-8, honeycomb like the car's.
    xr, yr = tach_path_point(7 / 8)
    xe, _ = tach_path_point(1.0)
    o.append(f'<rect x="{xr:.1f}" y="{yr - 13:.1f}" width="{xe - xr:.1f}" '
             f'height="13" fill="url(#hex)" opacity="0.95"/>')

    # Current rpm fills from the left.
    frac = max(0.0, min(1.0, s["rpm"] / 8000))
    pts = []
    n = 120
    for i in range(n + 1):
        x, y = tach_path_point(frac * i / n)
        pts.append(f'{x:.1f},{y - 10:.1f}')
    for i in range(n, -1, -1):
        x, y = tach_path_point(frac * i / n)
        pts.append(f'{x:.1f},{y - 1:.1f}')
    o.append(f'<polygon points="{" ".join(pts)}" fill="url(#revfill)"/>')

    o.append(txt(292, 232, "x1000 r/min", 16, LABEL, anchor="start"))

    # The swoop beneath the scale, dipping around the gear.
    o.append('<path d="M 262 344 L 700 344 C 804 344 804 410 908 410 '
             'L 1012 410 C 1116 410 1116 344 1220 344 L 1664 344" '
             f'fill="none" stroke="{REDLINE}" stroke-width="4"/>')
    o.append('<ellipse cx="960" cy="410" rx="310" ry="124" fill="url(#bloom)"/>')
    o.append(txt(960, 452, s["gear"], 152, WHITE, w="bold"))

    # Speed and mode badge, top right.
    o.append(txt(1716, 270, f'{s["mph"]}', 86, WHITE, w="bold", anchor="end"))
    o.append(txt(1722, 270, s["speed_unit"], 22, LABEL, anchor="start"))
    o.append(txt(1716, 200, s["mode"], 22, REDLINE if s["mode"] == "+R" else WHITE,
                 w="bold", anchor="end", sp=2))

    o.append(tell_tales(116, s["sim"]))

    # Lower zone in three, divided as the car divides it.
    for x in (660, 1270):
        o.append(f'<line x1="{x}" y1="446" x2="{x}" y2="586" stroke="#20212b" stroke-width="2"/>')

    o.append(media_block(452, 486, s, compact=True))
    o.append(txt(452, 576, s["clock_c"], 19, VALUE, fam=MONO))

    # ECU grid: 2 columns x 3 rows, with dashes where no sender exists.
    grid = [("coolant", s["coolant_f"], "°F"), ("intake", s["iat_f"], "°F"),
            ("oiltemp", DASH, "°F"), ("tps", s["tps"], "%"),
            ("oilpress", s["oil_psi"], "psi"), ("boost", s["boost"], "psi")]
    for i, (icon, val, unit) in enumerate(grid):
        col, row = i % 2, i // 2
        gx = 760 + col * 260
        gy = 478 + row * 50
        o.append(f'<circle cx="{gx - 44}" cy="{gy - 7}" r="11" fill="none" '
                 f'stroke="{LABEL}" stroke-width="1.8"/>')
        o.append(txt(gx - 44, gy - 2, icon[0].upper(), 12, LABEL))
        o.append(txt(gx + 56, gy, str(val), 26, VALUE, fam=MONO, anchor="end", w="bold"))
        o.append(txt(gx + 62, gy, unit, 15, LABEL, anchor="start"))

    o.append(trip_block(1480, 494, s, w=300))
    o.append('</svg>')
    return "\n".join(o)


STATE = dict(
    rpm=6200, mph=78, gear="4", mode="SPORT", speed_unit="mph",
    coolant_frac=0.56, fuel_frac=0.62,
    coolant_f=190, iat_f=88, oil_psi=61, tps=82, boost="-0.4",
    clock="9:35", clock_c="12:41 AM",
    media=None, range=None, avg=None, odo=None,
    sim=True,
)

if __name__ == "__main__":
    import subprocess
    for name, fn, mode in (("V1-twin-ring", build_twin_ring, "SPORT"),
                           ("V2-bar-tach", build_bar_tach, "+R")):
        st = dict(STATE, mode=mode)
        open(f"{name}.svg", "w").write(fn(st))
        subprocess.run(["rsvg-convert", "-w", str(W), "-h", str(H),
                        f"{name}.svg", "-o", f"{name}.png"], check=True)
        print("wrote", name)
