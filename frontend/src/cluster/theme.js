/*
 * Cluster palette and type.
 *
 * Dark is healthy. A lamp that is off is black, and the only things
 * that carry colour are things that mean something.
 */
export const COLORS = {
  bg: '#04050a',
  rim: '#d8d8e0',
  tick: '#c8c8d2',
  tickDim: '#8a8a96',
  white: '#f6f6f8',
  value: '#e8e8ec',
  label: '#8e8e9c',
  dim: '#5a5a68',
  red: '#E01020',
  redHot: '#ff2a1a',
  redDim: '#3a0d12',
  amber: '#F59E0B',
  green: '#36d07a',

  /* The one colour the shift lights take when the style is "classic".
   *
   * Shared so both clusters mean the same thing by it. The Default
   * Layout paints its lamps with a radial gradient, which an SVG rect
   * cannot have without a def per cell, so this is that gradient's
   * midpoint - the tone the bar actually reads as. Picking a second
   * orange here is how the two clusters start disagreeing about what
   * a setting means, which is the thing being fixed. */
  shiftClassic: '#FF6B35',
  lampOff: '#23232a',
  coolantCold: '#4aa8ff',   // the cold-engine marker; fades out as it warms

  /* What a full-screen panel is laid over.
   *
   * Dark and translucent rather than opaque, so the dash stays faintly
   * visible underneath. Not a blur: the Pi's V3D GPU is bad at
   * filters, and backdrop-filter is the worst of them because it has
   * to read back everything behind the element every frame. The
   * stylesheet already said as much and prescribed "a flat rgba",
   * which is this.
   *
   * It also means a lit telltale is not completely hidden by the
   * settings screen, which an opaque panel did hide. That is a side
   * effect of the look, but it is the right side effect. */
  scrim: 'rgba(9,9,11,0.88)',

  /* For a panel being read rather than browsed - a six-digit pairing
   * code, a password being typed. Still see-through, less so. */
  scrimStrong: 'rgba(8,8,10,0.94)',
  cellEmpty: null,          // genuinely not drawn
  trough: '#1d1e26',
};

/* Orbitron for labels, Eurostar Black for anything numeric. Both ship
 * in src/assets/fonts and are declared in index.css. */
/* The shift bar's five fills, in one place.
 *
 * Passed to shiftCellFill rather than reached for inside it, so the
 * decision stays a pure function of the setting and the tier and can
 * be tested without a palette. `unlit` is the bar's own trough rather
 * than COLORS.lampOff: the lamps sit on a dark rail and matching the
 * telltales would make an unlit lamp read as a gap in it. */
export const SHIFT_COLORS = {
  unlit: '#1a1a20',
  classic: COLORS.shiftClassic,
  green: COLORS.green,
  amber: COLORS.amber,
  red: COLORS.red,
};

export const FONT_UI = "'Orbitron', sans-serif";
export const FONT_NUM = "'Eurostar', 'Orbitron', sans-serif";

/** Colour of a crescent cell by position along the scale. */
export const cellColor = (t) => {
  const mix = (a, b, k) =>
    `#${[0, 1, 2]
      .map((i) => {
        const ca = parseInt(a.slice(1 + i * 2, 3 + i * 2), 16);
        const cb = parseInt(b.slice(1 + i * 2, 3 + i * 2), 16);
        return Math.round(ca + (cb - ca) * k)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')}`;
  return t < 0.5 ? mix('#f2e24c', '#ff9a1e', t / 0.5) : mix('#ff9a1e', '#ff3a18', (t - 0.5) / 0.5);
};

/**
 * Severity, as ISO 2575 uses it. This belongs to the lamp catalogue
 * rather than to each icon, so a new lamp inherits the convention
 * instead of picking its own colour.
 */
/**
 * The colours VTEC may be lit in, by name.
 *
 * The *name* is what goes in settings, never the hex. A hex in
 * localStorage is a copy of a palette value that stops tracking it the
 * moment the palette moves - the duplicated-constant problem this
 * project keeps paying for. Store 'green', resolve it here.
 *
 * Green and red only, which is the owner's choice. Amber is
 * deliberately absent: it is this project's caution colour, and an
 * engaged cam is not a caution.
 */
export const VTEC_COLORS = {
  green: COLORS.green,
  red: COLORS.red,
};

export const VTEC_COLOR_DEFAULT = 'green';

/** Resolve a stored name, falling back rather than drawing nothing. */
export const vtecLitColor = (name) =>
  VTEC_COLORS[name] || VTEC_COLORS[VTEC_COLOR_DEFAULT];

export const SEVERITY = {
  stop: COLORS.red,       // red: stop driving
  caution: COLORS.amber,  // amber: attend to it
  active: COLORS.green,   // green/blue: a system you chose is running
  info: '#4aa3ff',
};

/* How far down a telltale is drawn when nothing is watching it.
 *
 * A dark telltale is a claim: "checked, and fine". For a lamp with no
 * source wired that claim is false, so it is drawn faint instead and
 * reads as absent rather than as reassurance.
 *
 * Named here rather than written into each cluster, because the two
 * clusters drawing the same idea at two different opacities is how
 * this project's recurring bug gets started. The Default Layout had
 * it first; Track adopted it, and they now share the number.
 *
 * It is deliberately NOT a severity or a colour. The lamp keeps its
 * own lens colour either way - what changes is only how present it
 * looks. */
export const UNMONITORED_OPACITY = 0.35;

/* THE '89 FACE'S SCALE, here rather than in the layout because two
 * modules need it and they draw each other.
 *
 * Retro89Telltales sizes its squares in inches off the spare
 * housing; Neoclassical draws Retro89Telltales. With the constants
 * in Neoclassical the two imported each other, and the telltale
 * module read PX_PER_IN at module load while it was still in its
 * temporal dead zone: "Cannot access 'Ny' before initialization",
 * compiled clean, blank screen. Sixth blank page on this project and
 * the first caused by a cycle rather than by declaration order.
 *
 * theme.js imports nothing, so nothing it holds can be caught in a
 * cycle. That is the property being used here, not tidiness.
 *
 * 153.08 px/in is the panel's own scale. DIAL_SCALE 0.954 is the one
 * compromise on the face: the smallest shrink that leaves a band
 * above the dials wide enough for the telltale row.
 */
export const PX_PER_IN_89 = 153.08;
export const DIAL_SCALE_89 = 0.954;
export const px89 = (inches) =>
  Math.round(inches * PX_PER_IN_89 * DIAL_SCALE_89);
