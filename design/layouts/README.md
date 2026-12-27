# The candidate cluster layouts

Fifteen Honda and Acura instrument cluster arrangements, drawn at the
real panel size (1920 × 720), as the design reference for any new
cluster.

These lived only in an ephemeral container for weeks and were nearly
lost — which is the same staleness class as the launcher that was a
copy (#122). They are in the repo now so that regenerating them is a
command rather than an excavation.

## Running them

```sh
cd design/layouts
python3 make_svgs.py        # A-F
python3 make_svgs_r2.py     # G-O  (imports make_svgs, run it from here)
```

Fifteen `.svg` files land beside the scripts. To look at them:

```sh
rsvg-convert -w 1920 -h 720 A-three-dial-accord.svg -o A.png
```

`fl5_views.py` is the later, narrower study: the two FL5-derived views
(twin ring and bar tach) drawn in the project's own colours rather than
as wireframes.

## The fifteen

| | layout | lineage |
|---|---|---|
| A | Three-Dial Accord | classic three round dials |
| B | NSX Six-Gauge Row | six gauges across |
| C | S2000 Bar Tach | horizontal bar tach over digital speed |
| D | Two-Tier Civic | split-level |
| E | Type R Triple Ring | three rings plus a top rev bar |
| F | Insight Three-Zone | segmented, three zones |
| G | FL5 Twin Ring Sport | twin ring, sport |
| H | FL5 +R Bar Tach | bar tach, +R |
| I | FL5 Comfort Minimal | pared back |
| J | Round Gauge Side Panels | round centre, panels either side |
| K | Bar Gauge Curved Top | bar gauge, curved top rail |
| L | Acura Swap Slot | swappable slot |
| M | Track Minimal | stripped for track use |
| N | 1983 Accord LCD | the 80s LCD look |
| O | Acura C-Bracket | C-bracket framing |

**What shipped is a hybrid of two of them**: the S2000 bar tach from C
became the crescent, over an FL5 valley from the G/H pair.

**Two already have names reserved in the code.** `cluster/registry.js`
carries `twin_ring` and `neoclassical` as `built: false` entries —
Twin Ring is layout **G**, and Neoclassical '89 is closest to layout
**A**.

## What these are and are not

Arrangement studies: proportion, spacing, where things sit, and what
fits in 109.6 mm of panel height. **Not** colour, texture or trim —
they are deliberately drawn as white wireframes so the layout is the
only thing being judged.

The reasoning behind them — the height budget at 2.67:1, legibility
floors with the arithmetic shown, tick spacing, and an era-by-era
survey of Honda clusters from 1972 — is in the research report that
accompanied them.
