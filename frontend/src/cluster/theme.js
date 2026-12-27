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
  lampOff: '#23232a',
  coolantCold: '#4aa8ff',   // the cold-engine marker; fades out as it warms
  cellEmpty: null,          // genuinely not drawn
  trough: '#1d1e26',
};

/* Orbitron for labels, Eurostar Black for anything numeric. Both ship
 * in src/assets/fonts and are declared in index.css. */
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
export const SEVERITY = {
  stop: COLORS.red,       // red: stop driving
  caution: COLORS.amber,  // amber: attend to it
  active: COLORS.green,   // green/blue: a system you chose is running
  info: '#4aa3ff',
};
