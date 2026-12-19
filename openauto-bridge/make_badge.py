#!/usr/bin/env python3
"""Build the badge the OpenAuto waiting screen shows.

Source is frontend/public/assets/gauges/honda-logo.png - the same file
BootSequence.jsx loads as LOGO_SRC, so the waiting screen and the dash's
own boot screen are the same artwork rather than two drawings that drift
apart.

The boot screen's name phase puts the logo under

    filter: drop-shadow(0 0 40px rgba(200, 0, 0, 0.4))

which is a blurred red copy of the logo's own silhouette sitting behind
it. That is reproduced here rather than referenced, because the waiting
screen is Qt: there is no CSS, and a QLabel cannot blur anything. Baking
it into the PNG costs nothing at runtime, which matters on a screen that
appears while the Pi is already busy bringing Android Auto up.

CSS blur radius is about twice the gaussian sigma, and the 40px above is
quoted against a 224px-wide logo, so the ratio is what carries over when
the logo is drawn larger here:

    sigma = (40 / 2) * (LOGO_WIDTH / 224)

Output is deliberately larger than it is displayed at. Qt scales an
<img> given width and height attributes, and scaling down is kind;
scaling up is not. Rendering at 512 and displaying near 210 leaves room
to make the badge bigger later without regenerating anything.

    python3 openauto-bridge/make_badge.py

Writes openauto-bridge/assets/frank_badge.png.
"""

import sys
from pathlib import Path

from PIL import Image, ImageFilter

CANVAS = 512
LOGO_WIDTH = 300
GLOW_RGB = (200, 0, 0)
GLOW_ALPHA = 0.40          # the 0.4 in rgba(200, 0, 0, 0.4)
GLOW_PASSES = 3            # a drop-shadow this wide reads thin in one

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "frontend/public/assets/gauges/honda-logo.png"
TARGET = ROOT / "openauto-bridge/assets/frank_badge.png"


def main() -> int:
    if not SOURCE.exists():
        sys.exit(f"missing source logo: {SOURCE}")

    logo = Image.open(SOURCE).convert("RGBA")

    # Trim first. The source is 500x500 with the logo occupying about
    # 232x193 of it, so scaling the file as-is would size the padding
    # rather than the mark.
    box = logo.getbbox()
    if box:
        logo = logo.crop(box)

    height = round(logo.height * LOGO_WIDTH / logo.width)
    logo = logo.resize((LOGO_WIDTH, height), Image.LANCZOS)

    sigma = (40 / 2) * (LOGO_WIDTH / 224)

    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    left = (CANVAS - LOGO_WIDTH) // 2
    top = (CANVAS - height) // 2

    # The glow: the logo's own alpha, blurred, tinted, laid down first.
    silhouette = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    tint = Image.new("RGBA", logo.size, GLOW_RGB + (255,))
    silhouette.paste(tint, (left, top), logo)

    for _ in range(GLOW_PASSES):
        glow = silhouette.filter(ImageFilter.GaussianBlur(sigma))
        alpha = glow.getchannel("A").point(lambda v: round(v * GLOW_ALPHA))
        glow.putalpha(alpha)
        canvas = Image.alpha_composite(canvas, glow)

    canvas.paste(logo, (left, top), logo)

    TARGET.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(TARGET)
    print(f"wrote {TARGET.relative_to(ROOT)}  {canvas.size[0]}x{canvas.size[1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
