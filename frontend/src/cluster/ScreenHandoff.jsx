import React from 'react';
import { useScreenHandoff } from './useScreenHandoff';

/**
 * The black the dash dips through when autoapp takes the screen or
 * gives it back.
 *
 * A plain div and one transition on opacity. No framer-motion, no
 * per-frame state, no blur: opacity on a solid colour is the one
 * thing a Pi 5's compositor does for free, and this is the layer that
 * sits over the whole cluster.
 *
 * pointer-events: none matters. This is over the settings cog and
 * every other touch target on the dash, and it spends almost all of
 * its life fully transparent. Without it an invisible sheet would be
 * swallowing taps.
 */
export const ScreenHandoff = () => {
  const { opacity, ms } = useScreenHandoff();

  return (
    <div
      aria-hidden="true"
      data-testid="screen-handoff"
      style={{
        position: 'absolute',
        inset: 0,
        background: '#000000',
        opacity,
        transition: `opacity ${ms}ms ease-in-out`,
        pointerEvents: 'none',
        /* Over the cluster and the settings panel, under nothing. */
        zIndex: 60,
        /* Its own layer, so fading it does not repaint the gauges
         * underneath on every frame of the transition. */
        willChange: 'opacity',
      }}
    />
  );
};

export default ScreenHandoff;
