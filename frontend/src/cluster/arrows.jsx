/*
 * Turn arrows.
 *
 * Carried over from openauto-nav/assets, where they were sixteen
 * standalone SVG files loaded by a QML Image. Inline here for the
 * same reason the warning lamps are inline: one `color` drives the
 * whole drawing, so an arrow can go bright for an imminent turn
 * without keeping a second copy of the file in a second colour.
 *
 * Generated from those files rather than retyped, then checked - the
 * destination pin had a hardcoded fill="white" that a careless
 * find-and-replace on stroke="white" alone would have left behind,
 * giving one arrow in sixteen that ignored the colour it was told.
 *
 * Drawn in a 48x48 box.
 */

export const ARROW_BOX = 48;

export const ARROWS = {
  destination: (color) => (
    <>
      <circle cx="24" cy="18" r="6" fill={color}/>
      <path d="M24 26V40" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M18 34H30" stroke={color} strokeWidth="3" strokeLinecap="round" />
    </>
  ),

  ferry: (color) => (
    <>
      <path d="M8 34H40" stroke={color} strokeWidth="2" opacity="0.3" />
      <path d="M10 30C14 22 20 20 24 20C28 20 34 22 38 30" stroke={color} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <rect x="14" y="14" width="20" height="10" rx="2" stroke={color} strokeWidth="2" fill="none" />
      <path d="M18 14V10H30V14" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  keep_left: (color) => (
    <>
      <path d="M28 40V18L18 10" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 20V10H28" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  keep_right: (color) => (
    <>
      <path d="M20 40V18L30 10" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 20V10H20" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  merge_left: (color) => (
    <>
      <path d="M24 40V24L12 18" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 26V18H20" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M24 24V10" stroke={color} strokeWidth="3" strokeLinecap="round" opacity="0.3" />
    </>
  ),

  merge_right: (color) => (
    <>
      <path d="M24 40V24L36 18" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M36 26V18H28" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M24 24V10" stroke={color} strokeWidth="3" strokeLinecap="round" opacity="0.3" />
    </>
  ),

  roundabout: (color) => (
    <>
      <circle cx="24" cy="24" r="12" stroke={color} strokeWidth="2.5" fill="none" opacity="0.5" />
      <path d="M24 40V36" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M24 12V8" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M12 16L16 12" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  sharp_left: (color) => (
    <>
      <path d="M32 40V30L10 18" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 28V18H20" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  sharp_right: (color) => (
    <>
      <path d="M16 40V30L38 18" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M38 28V18H28" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  slight_left: (color) => (
    <>
      <path d="M30 40V28L14 14" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 24V14H24" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  slight_right: (color) => (
    <>
      <path d="M18 40V28L34 14" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M34 24V14H24" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  straight: (color) => (
    <>
      <path d="M24 40V12" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M15 20L24 8L33 20" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  turn_left: (color) => (
    <>
      <path d="M32 40V24H12" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 16L10 24L20 32" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  turn_right: (color) => (
    <>
      <path d="M16 40V24H36" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M28 16L38 24L28 32" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  uturn_left: (color) => (
    <>
      <path d="M16 38V28" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M16 28C16 18 24 12 32 12" stroke={color} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M32 12C32 12 32 18 32 20" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M28 16L32 12L36 16" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  uturn_right: (color) => (
    <>
      <path d="M32 38V28" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M32 28C32 18 24 12 16 12" stroke={color} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M16 12C16 12 16 18 16 20" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M12 16L16 12L20 16" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
};

export default ARROWS;
