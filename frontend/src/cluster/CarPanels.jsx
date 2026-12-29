import React, { useMemo } from 'react';
import { CAR_VIEWBOX, CAR_PATHS } from './carGeometry';
import { PANEL_IDS, PANEL_OPEN, PANEL_CLOSED } from './doorState';

/**
 * FRAN in the middle of the cluster, with whichever panel is open
 * lit.
 *
 * The geometry and the viewing angle are in carGeometry.js. What is
 * here is how the drawing answers three different questions, because
 * a panel can be open, shut, or not watched at all, and the third is
 * the one most clusters get wrong by drawing it the same as the
 * second.
 *
 *   open     amber fill and a bright edge
 *   closed   a normal panel line, the same weight as the body
 *   unknown  a faint line, the same treatment the telltales use
 *
 * Nothing is wired yet, so today every panel is unknown and the car
 * reads as a shape rather than a report. That is deliberate: crisp
 * shut-lines would be a claim that the doors are shut.
 *
 * The far side is drawn through the body. At this angle the roof
 * covers the far doors completely - that was checked by sweeping the
 * camera from 30 to 75 degrees of elevation, and they never emerge,
 * because the roof spans the car's full width. So rather than tilt
 * to an angle that stops looking like FRAN, the far shut-lines are
 * clipped to the car's own silhouette and drawn over it. Inside the
 * outline it reads as seeing through the car; outside it would just
 * be two rectangles floating next to it, which is what it looked
 * like before the clip.
 */

/* Body parts, in paint order. Far side first, near side over it, so
   the far panels and the nose cap are occluded the way they should
   be. */
const BODY_ORDER = [
  ['side_far', '#121219', '#4a4a54', 1.0],
  ['nose', '#121219', '#4a4a54', 1.0],
  ['hood', '#13131a', '#b9b9c6', 1.1],
  ['wind', '#1d1d28', '#55555f', 0.9],
  ['roof', '#13131a', '#b9b9c6', 1.1],
  ['backlight', '#1d1d28', '#55555f', 0.9],
  ['trunk', '#13131a', '#b9b9c6', 1.1],
  ['face_rear', '#121219', '#4a4a54', 0.9],
  ['lamp_rear_l', '#2a1216', '#55555f', 0.9],
  ['lamp_rear_r', '#2a1216', '#55555f', 0.9],
  ['wheel_rf', '#07070c', '#4a4a54', 0.9],
  ['side_near', '#121219', '#c9c9d4', 1.4],
  ['lamp_r', '#1a1a24', '#55555f', 0.8],
  ['lamp_l', '#20202b', '#c9c9d4', 1.0],
  ['glass_fl', '#1d1d28', '#55555f', 0.9],
  ['glass_rl', '#1d1d28', '#55555f', 0.9],
  ['arch_fn', 'none', '#55555f', 1.0],
  ['arch_rn', 'none', '#55555f', 1.0],
  ['wheel_fn', '#07070c', '#c9c9d4', 1.1],
  ['wheel_rn', '#07070c', '#c9c9d4', 1.1],
  ['belt_near', 'none', '#55555f', 0.9],
];

/* The paths whose union is the car's outline, for clipping the far
   side's shut-lines to it. */
const SILHOUETTE = ['side_far', 'side_near', 'hood', 'roof', 'trunk', 'wind', 'backlight'];

/* Which panels are on the far side, and so drawn through the body. */
const FAR_PANELS = ['door_fr', 'door_rr'];

const OPEN_FILL = 'rgba(232,163,61,0.30)';
const OPEN_EDGE = '#e8a33d';
const SHUT_EDGE = '#8f8f9c';
const UNKNOWN_EDGE = '#34343d';

export function panelStroke(state) {
  if (state === PANEL_OPEN) return OPEN_EDGE;
  if (state === PANEL_CLOSED) return SHUT_EDGE;
  return UNKNOWN_EDGE;
}

export function panelFill(state) {
  return state === PANEL_OPEN ? OPEN_FILL : 'none';
}

export function panelWidth(state) {
  return state === PANEL_OPEN ? 1.8 : 0.9;
}

/* `simulated` is not drawn inside the car: the viewBox is tight to
 * the body, so a tag placed in it lands on the rear wheel and gets
 * clipped by the edge. The caller puts it under the drawing. */
const CarPanels = ({
  states = {},
  width = 460,
  testId = 'car-panels',
}) => {
  const vb = CAR_VIEWBOX.split(' ').map(Number);
  const height = useMemo(() => Math.round((width * vb[3]) / vb[2]), [width, vb]);
  const clipId = 'car-silhouette';

  const panel = (id) => {
    const dPath = CAR_PATHS[id];
    if (!dPath) return null;
    const st = states[id];
    return (
      <path
        key={id}
        d={dPath}
        fill={panelFill(st)}
        stroke={panelStroke(st)}
        strokeWidth={panelWidth(st)}
        strokeLinejoin="round"
        data-testid={`car-panel-${id}`}
        data-state={st || 'unknown'}
      />
    );
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox={CAR_VIEWBOX}
      data-testid={testId}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          {SILHOUETTE.map((k) => <path key={k} d={CAR_PATHS[k]} />)}
        </clipPath>
      </defs>

      {BODY_ORDER.map(([k, fill, stroke, w]) => (
        CAR_PATHS[k] ? (
          <path
            key={k}
            d={CAR_PATHS[k]}
            fill={fill}
            stroke={stroke}
            strokeWidth={w}
            strokeLinejoin="round"
          />
        ) : null
      ))}

      {/* The far side, seen through the car. */}
      <g clipPath={`url(#${clipId})`} opacity="0.85" data-testid="car-far-panels">
        {FAR_PANELS.map(panel)}
      </g>

      {PANEL_IDS.filter((id) => !FAR_PANELS.includes(id)).map(panel)}

    </svg>
  );
};

export default CarPanels;
