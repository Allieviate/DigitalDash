import React from 'react';
import { IsoLampGlyph } from '../../cluster/isoIcons';
import { useSignalIsAvailable, useVehicleData } from '../../contexts/VehicleDataContext';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { useSelfTest } from '../../cluster/selfTest';
import { LAMP_CATALOGUE } from '../../cluster/chrome';
import { UNMONITORED_OPACITY } from '../../cluster/theme';

/* The Default Layout's telltales, as ISO 7000 symbols.
 *
 * They were lucide icons - generic interface glyphs standing in for
 * automotive telltales. CHECK ENGINE was a circle with an
 * exclamation mark, OIL PRESSURE a water droplet, BRAKE a dot in a
 * circle and ABS a shield.
 *
 * The last pair is the #150 complaint wearing different clothes: the
 * owner reported then that brake and ABS looked the same, and here
 * they were a circled dot and a shield, neither of which is the
 * symbol on his car. A driver learns telltales once, from the
 * handbook and from every other car they have driven, and a cluster
 * that invents its own vocabulary makes them read the caption
 * instead of the lamp.
 *
 * Track has been ISO since #149. This is the same `icon` key into
 * the same table, so the two clusters now draw one symbol set.
 */
/*
 * What a lamp looks like on this cluster.
 *
 * THE FIELD MAP, because three of these sound alike and are not.
 * A comment in this file claimed `critical` governed hiding; it does
 * not, and the mistake survived a review.
 *
 *   icon       which ISO symbol to draw. Also stated in Track's
 *              LAMP_CATALOGUE for the seven lamps both carry;
 *              lampTablesAgree holds the two in step.
 *   label      the word under the symbol, in caps, as the dash shows
 *              it. Track's `name` is the same lamp in sentence case
 *              for the settings list - different audiences, not a
 *              duplicate.
 *   color      what it is drawn in. NOT derivable from severity:
 *              the beams are green and blue and have no severity at
 *              all, being statuses rather than faults.
 *   critical   whether a lit lamp holds STEADY. A non-critical lamp
 *              pulses for attention; a critical one does not,
 *              because a pulsing lamp for something that is already
 *              red adds noise rather than urgency. Nothing to do
 *              with hiding.
 *
 * Hideability is PERMANENT_LAMPS below, which is derived from
 * Track's catalogue rather than restated here.
 */
export const WARNING_CONFIG = {
  /* The overflow pair, from Track's LAMP_OVERFLOW_CATALOGUE.
   *
   * Both are body electrical and neither is wired, so neither draws
   * today - see overflowVisible: an overflow slot with no sender
   * behind it would be a dark box claiming to watch something that
   * is not connected, which is the same lie that came out of the
   * VTEC indicator. They appear as the wiring does, one at a time.
   *
   * They are here so the two clusters cannot disagree about which
   * lamps exist. The owner asked for "about four more on both
   * sides" in the gap beside the shift lights; this is the first
   * two of that, and the row takes the rest as they are defined
   * rather than needing a second decision about where they go. */
  low_beam: {
    icon: 'low_beam',
    label: 'HEADLIGHTS',
    color: '#4ADE80',
    critical: false,
  },
  high_beam: {
    icon: 'high_beam',
    label: 'HIGH BEAM',
    color: '#60A5FA',
    critical: false,
  },
  /* Same lamp Track carries, in the same catalogue position - the
     owner asked for the two clusters to say this the same way
     rather than one having a green LIVE tag in the corner and the
     other a telltale. Amber, because an ECU link that has gone is a
     caution, not a failure of the engine. */
  ecu_link: {
    icon: 'ecu',
    label: 'ECU LINK',
    color: '#F59E0B',
    critical: false,
  },
  check_engine: {
    icon: 'mil',
    label: 'CHECK ENGINE',
    /* Amber, which is what a factory MIL is.
     *
     * This was red here and 'caution' severity in Track's catalogue
     * - the two clusters saying different things about the same
     * fault, found by the cross-check in lampTablesAgree. Asked
     * which way to settle it, the owner: "keep it as factory as
     * possible."
     *
     * Factory is amber. An amber MIL means have it looked at; red is
     * for the faults that end a drive - oil pressure, brake,
     * coolant, airbag - and those stay red in both tables. The
     * 10th-generation Honda this cluster is modelled on uses amber
     * too.
     *
     * `critical` stays true, and that is NOT about hiding - a claim
     * made in this comment when it was first written, and wrong.
     * `critical` controls whether a lit lamp pulses: a critical one
     * holds steady, a non-critical one pulses for attention.
     * Hideability is PERMANENT_LAMPS, a different thing entirely.
     * Check engine holds steady because a pulsing amber MIL reads as
     * more urgent than the fault is. */
    color: '#F59E0B',
    critical: true
  },
  oil_pressure_warning: {
    icon: 'oil',
    label: 'OIL PRESSURE',
    color: '#EF4444',
    critical: true
  },
  high_coolant: {
    icon: 'temp',
    label: 'TEMP HIGH',
    color: '#EF4444',
    critical: true
  },
  low_fuel: {
    icon: 'fuel',
    label: 'LOW FUEL',
    color: '#F59E0B',
    critical: false
  },
  maintenance: {
    icon: 'service',
    label: 'SERVICE',
    color: '#F59E0B',
    critical: false
  },
  brake_warning: {
    icon: 'brake',
    label: 'BRAKE',
    color: '#EF4444',
    critical: true
  },
  abs_warning: {
    icon: 'abs',
    label: 'ABS',
    color: '#F59E0B',
    critical: false
  },
  /* SRS, and it was missing entirely.
   *
   * airbag_warning has been a live boolean in signals.py, a
   * 'stop' severity entry in Track's LAMP_CATALOGUE, and in the
   * settings panel's list of lamps that can never be hidden - while
   * having no entry here at all. So WarningLight had no icon, no
   * colour and no label for it, and drew an empty box.
   *
   * Nothing failed: the lamp was simply never placed on this cluster,
   * so nobody asked it to draw. It only surfaced when the gauge-gap
   * slots gave it somewhere to go and the render came back with a
   * zero-sized element.
   *
   * SRS rather than AIRBAG, which is what the owner calls it and
   * what the car's own label would say. */
  airbag_warning: {
    icon: 'airbag',
    label: 'SRS',
    color: '#EF4444',
    critical: true
  }
};

/*
 * Which tell-tales may be hidden, and what it costs to hide them.
 *
 * Not every lamp carries the same consequence, and pretending they do
 * is its own hazard: one blanket warning over the whole list tells a
 * driver that hiding LOW FUEL is as grave as hiding OIL PRESSURE.
 * Once they learn that is false they discount the warning everywhere,
 * including where it mattered.
 *
 * So the list is tiered. These three cannot be removed at all. They
 * can be moved, resized and restyled - the cluster is still yours -
 * but they cannot be made to disappear, because the gap between
 * noticing and not noticing them is measured in seconds to minutes of
 * engine or vehicle life.
 *
 * Honda arrived at the same rule independently: the 11th-generation
 * owner's manual documents a hide/show list in which some items are
 * greyed out and cannot be removed.
 */
/*
 * Which lamps cannot be hidden - derived, not hand-kept.
 *
 * This was a literal Set, and Track's LAMP_CATALOGUE carried the
 * same fact as `permanent: true` on each entry. Two statements of
 * one thing, which drifted exactly once: airbag_warning was
 * permanent on Track and absent here, and only a cross-check caught
 * it. Deriving removes the second statement rather than guarding it.
 *
 * Filtered to lamps this cluster actually draws, which is why
 * `charging` does not appear: it is permanent on Track and has no
 * WARNING_CONFIG entry, because this layout reads charging off the
 * battery gauge's own danger band rather than as a separate lamp.
 *
 * NOT the same as `critical`. This is about the hide switch in
 * settings; `critical` is about whether a lit lamp pulses.
 */
export const PERMANENT_LAMPS = new Set(
  LAMP_CATALOGUE.filter((l) => l.permanent && WARNING_CONFIG[l.id]).map((l) => l.id),
);

/*
 * Shown once, the first time a given lamp is hidden.
 *
 * Each names what THAT lamp failing to reach you actually costs, in
 * plain terms. A driver who knows the consequence can make the call
 * for themselves, which is the point - this is informed consent, not
 * an obstacle course.
 */
export const LAMP_CONSEQUENCE = {
  check_engine:
    'The engine management light. Hidden, a fault that would normally '
    + 'show here reaches you only if something else goes wrong first. '
    + 'Often emissions-related, occasionally the first sign of damage.',
  abs_warning:
    'Anti-lock braking. Hidden, you will not know ABS has dropped out '
    + 'until you need it and the wheels lock. Normal braking is '
    + 'unaffected.',
  low_fuel:
    'Low fuel. Hidden, the fuel bar is the only thing left watching, '
    + 'and running a pump dry is hard on it.',
  maintenance:
    'Service reminder. The least consequential lamp to hide; nothing '
    + 'time-critical is reported through it.',
};

/*
 * Whether a lamp is drawn at all.
 *
 * Hiding governs the NORMAL state, never the alarm state. A lamp the
 * driver has hidden still appears the moment it fires, because the
 * reason to hide one is to keep a clean cluster when nothing is wrong
 * - not to be left uninformed when something is.
 *
 * That is what makes this safe to offer. Without it, hiding a lamp
 * would mean silencing it, and no warning dialog would make that an
 * acceptable trade.
 */
export function isLampShown(type, active, hiddenByUser) {
  if (PERMANENT_LAMPS.has(type)) return true;
  if (active) return true;
  return !hiddenByUser;
}

/* The lit telltale's bloom.
 *
 * It was a box-shadow, and a box-shadow paints OUTSIDE the element's
 * border box - so the glow began at the edge of a box that had
 * nothing in it, leaving the glyph, then a gap, then a ring of
 * colour floating around it. The owner spotted it straight away:
 * "they have a weird ring around them."
 *
 * A radial gradient is the right tool and one the house rules
 * already allow in place of blur: strongest behind the glyph and
 * fading to nothing, so there is no edge anywhere for a ring to form
 * on. The box is sized so the gradient has room to fade out in -
 * painted into a box the size of the glyph it would be clipped flat
 * and look like a disc, which is the same fault wearing a different
 * hat.
 *
 * Still no filter: drop-shadow forces the element onto its own
 * compositing layer and re-rasterises it every frame, which on a Pi
 * driving 1920x720 is the cost nobody budgets for. A gradient is
 * painted once. */
const GLOW_BOX = 46;

/* The lamp's own vertical padding, and the gap under it.
 *
 * Both were buried - 8px inside a style object, 6px inside an
 * `mt-1.5` class - and both are load-bearing for how the row reads,
 * so they are named and measured here instead.
 *
 * LAMP_PAD_Y is what lifts the icons. It exists for the chip drawn
 * around a lamp when mil_borders is on; with borders off, which is
 * the default, most of it was dead space above the glyph.
 *
 * LAMP_WORD_GAP puts the word on the GLOW'S PERIMETER rather than
 * below the box that contains it. The owner's reasoning, and it is
 * the right one: "the perimeter of the glow actually is a good spot
 * to sit it. Just to show that they actually belong together."
 *
 * The arithmetic that makes 2 the right number: glowFor() fades to
 * transparent at 72% of the radius, so on a 46px box the visible
 * bloom stops about 6.5px inside the bottom edge. A word 2px below
 * the box therefore lands roughly 8px past where the glow actually
 * disappears - against the perimeter, touching nothing. The glyph is
 * 28px centred, so its bottom is 11px clear of the word, which is
 * the "don't intersect" the owner asked for twice. */
const LAMP_PAD_Y = 4;
const LAMP_WORD_GAP = 2;

export { LAMP_PAD_Y, LAMP_WORD_GAP };

export function glowFor(hex) {
  return `radial-gradient(circle, ${hex}3d 0%, ${hex}24 38%, ${hex}0f 58%, transparent 72%)`;
}

export const WarningLight = ({ type, active, className = '', hideWord = false }) => {
  // Off by default. The chip around each lamp was always drawn, lit or
  // not, which reads as a row of empty boxes rather than as tell-tales.
  const showChrome = useSettingsSelector((s) => Boolean(s.mil_borders));

  // A dark tell-tale is a claim: "checked, and fine". For BRAKE, ABS
  // and SERVICE that claim is currently false - they are body
  // electrical or have no source at all, so nothing is watching them.
  // An unmonitored lamp is drawn faint so it reads as absent rather
  // than as reassurance.
  const monitored = useSignalIsAvailable(type);
  const selfTest = useSelfTest();
  const hiddenByUser = useSettingsSelector(
    (st) => st.lamp_visibility?.[type] === false
  );

  const config = WARNING_CONFIG[type];
  if (!config) return null;

  /* The startup self-test lights everything, and overrides both of
     the rules below.
     
     It overrides `hidden` because a lamp the driver chose not to see
     day to day still has to prove it can light - hiding is about
     clutter, not about opting out of the check.
     
     It overrides `monitored` for a subtler reason. A lamp nothing is
     feeding is drawn faint the rest of the time, because a dark
     telltale is a claim that it was checked and is fine. During a
     bulb check the claim being made is a different one - "this bulb
     works" - and that is true whether or not a sender is wired to it
     yet. Real clusters light lamps for options the car does not even
     have, for exactly this reason.
     
     Called up with the other hooks, above the early return for an
     unknown lamp type - a hook after a conditional return is a hook
     that does not run on every render. */

  // Hidden governs the normal state, never the alarm state - a lamp
  // the driver has hidden still appears the moment it fires.
  if (!selfTest && !isLampShown(type, active, hiddenByUser)) return null;

  const lit = selfTest || (active && monitored);

  // The border stays in the box model even when hidden, just
  // transparent. Dropping it entirely would shrink each lamp by 2px
  // and shift every widget position saved in the layout.
  const borderColor = showChrome
    ? (lit ? config.color + '40' : 'rgba(255,255,255,0.08)')
    : 'transparent';

  const background = showChrome
    ? (lit ? `${config.color}15` : 'rgba(255,255,255,0.04)')
    : 'transparent';

  return (
    <div 
      className={`
        flex flex-col items-center justify-center transition-all duration-200
        ${className}
      `}
      style={{
        padding: `${LAMP_PAD_Y}px 12px`,
        borderRadius: 8,
        background,
        border: `1px solid ${borderColor}`,
        opacity: monitored ? 1 : UNMONITORED_OPACITY,
      }}
      data-testid={`warning-${type}`}
      data-active={lit}
      data-monitored={monitored}
      title={monitored ? undefined : `${config.label}: no source wired`}
    >
      {/* The glow is a box-shadow on a wrapper, not a drop-shadow on
          the symbol.
          drop-shadow is a filter: it forces the element onto its own
          compositing layer and re-rasterises it every frame, and on a
          Pi driving 1920x720 that is the cost nobody budgets for.
          box-shadow paints a blurred rectangle and never reads back
          the element's own alpha, so it is far cheaper and reads the
          same at arm's length. The two CSS rules that did the same
          thing through `.warning-light.active` and `.critical` went
          with it - they were the last filter-class rules left in the
          frontend. */}
      <div
        className={`warning-light ${lit && !config.critical ? 'animate-pulse-glow' : ''}`}
        style={{
          color: lit ? config.color : '#71717a',
          width: GLOW_BOX,
          height: GLOW_BOX,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '50%',
          background: lit ? glowFor(config.color) : 'none',
        }}
        data-testid={`warning-glow-${type}`}
        /* Stated as an attribute as well as painted.
         *
         * The glow is a radial gradient now, and jsdom drops
         * gradients it cannot parse - handing back an empty string
         * rather than a wrong one - so a test reading the rendered
         * style can no longer tell a lit lamp from a dark one. That
         * is a limit of the harness, not a reason to settle for a
         * weaker assertion, so the fact is published where the DOM
         * can see it and the shape of it is checked at the source. */
        data-glow={lit ? 'on' : 'off'}
      >
        <IsoLampGlyph icon={config.icon} size={28} title={config.label} />
      </div>
      {/* The word is dropped only where the symbol carries itself.
          The owner's own rule for the tight spots: "make the ones
          that go there basically easily noticeable in terms of like
          it's a familiar light. That everyone should know." The
          headlight and main-beam symbols are the two that qualify
          most plainly - they are on every car ever made - and
          dropping their words is what makes two lamps fit a 151px
          gap that ECU LINK's second line would otherwise blow. */}
      {!hideWord && (
        <span
          className="text-[10px] uppercase tracking-wider font-medium font-orbitron"
          style={{ color: lit ? config.color : '#71717a', marginTop: LAMP_WORD_GAP }}
          data-testid={`warning-word-${type}`}
        >
          {config.label}
        </span>
      )}
    </div>
  );
};

// WARNING PANEL - MORE SPREAD OUT
export const WarningPanel = ({ className = '' }) => {
  const { signals } = useVehicleData();
  
  const warnings = [
    { type: 'check_engine', active: signals.check_engine },
    { type: 'oil_pressure_warning', active: signals.oil_pressure_warning },
    { type: 'high_coolant', active: signals.high_coolant },
    { type: 'low_fuel', active: signals.low_fuel },
    { type: 'maintenance', active: signals.maintenance },
    { type: 'brake_warning', active: signals.brake_warning },
    { type: 'abs_warning', active: signals.abs_warning },
  ];

  return (
    <div
      className={`flex items-center justify-center ${className}`}
      style={{ gap: '50px' }}
      data-testid="warning-panel"
    >
      {warnings.map(({ type, active }) => (
        <WarningLight key={type} type={type} active={active} />
      ))}
    </div>
  );
};

// Turn Signal Arrow — thick solid chevron, ALWAYS filled, never hollow
// Active: bright green with soft glow | Inactive: dim dark green
/* The Default Layout's turn arrows: ISO 7000 ref 0276, and no blur.
 *
 * They were a hand-drawn chevron path with two filters on them. One
 * was an feGaussianBlur on the arrow itself, applied only while the
 * lamp was lit - so the filter ran during exactly the thing a turn
 * signal does, which is blink. The other was a `filter: blur(18px)`
 * on a bloom div that was always mounted and merely faded, with
 * `willChange: opacity` holding it on its own compositing layer for
 * the life of the page whether or not the indicator was on.
 *
 * The bloom survives without the blur, because a radial gradient
 * with soft stops already IS a soft edge - that is why the Track
 * cluster's glow is `cl-bloom`, a gradient, and was never subject to
 * the no-blur rule. Blurring a gradient is paying a filter pass to
 * reproduce what the gradient was already doing.
 *
 * The chevron is now the same ISO arrow the Track cluster draws, from
 * the same table, so the two clusters agree on what a turn signal
 * looks like.
 */
export const TurnArrow = ({ direction, active }) => {
  const icon = direction === 'left' ? 'turn_left' : 'turn_right';

  // Lit: the ISO green. Dark: still visible, so its place is learnable
  // before it ever lights.
  const color = active ? '#3DA864' : '#1e3326';

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: 80, height: 70 }}
      data-testid={`turn-arrow-${direction}`}
      data-active={active ? 'true' : 'false'}
    >
      {/* Soft bloom - a gradient, not a blurred one. Always mounted
          and faded by opacity, which is cheap; what was expensive was
          the filter that used to sit on top of it. */}
      <div
        style={{
          position: 'absolute',
          inset: -12,
          borderRadius: '50%',
          background:
            'radial-gradient(circle, rgba(45,140,78,0.42) 0%, rgba(45,140,78,0.16) 45%, transparent 72%)',
          opacity: active ? 1 : 0,
          transition: active ? 'opacity 0.02s' : 'opacity 0.12s ease-out',
          pointerEvents: 'none',
        }}
      />
      <div style={{ color, position: 'relative', zIndex: 1 }}>
        <IsoLampGlyph icon={icon} size={56} title={`Turn ${direction}`} />
      </div>
    </div>
  );
};


// Turn Signals Row — always visible, solid filled
export const TurnSignalsRow = ({ className = '' }) => {
  const { signals } = useVehicleData();

  return (
    <div className={`flex items-center justify-center gap-4 ${className}`} data-testid="turn-signals">
      <TurnArrow direction="left" active={signals.turn_left} />
      <TurnArrow direction="right" active={signals.turn_right} />
    </div>
  );
};

export default WarningPanel;
