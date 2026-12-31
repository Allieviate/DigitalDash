import React, { useState, useCallback, useEffect } from 'react';
import {
  useVehicleData, useVehicleSignal, useSignalIsAvailable,
} from '../../contexts/VehicleDataContext';
import { useShiftPoints } from '../../cluster/useShiftPoints';
import { tachNumerals } from '../../cluster/tachScale';
import { vtecIndicatorState } from '../../cluster/markerState';
import { vtecLitColor } from '../../cluster/theme';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { GaugePod } from './Retro89Cluster';
import { useGaugeNotice } from '../../cluster/gaugeNotice';
import { onEditLayoutRequest } from '../../cluster/editLayoutRequest';
import { ShiftLightsBar, DigitalSpeed, GearDisplay } from './DashWidgets';
import { WarningLight, TurnArrow } from './WarningPanel';
import { dimStyle } from '../../lib/brightness';
import { unitLabel } from '../../lib/units';
import { useUnit } from '../../lib/useUnit';
import { speedoScale } from '../../cluster/speedoScale';
import { FuelGauge, CoolantGauge, BatteryGauge, OilPressureGauge } from './InfoGauges';
import EditableWidget from './EditableWidget';
import DefaultLowerZone from './DefaultLowerZone';
import { ecuLinkLabel, ecuLinkState } from '../../cluster/ecuLink';
import {
  TONE_COLOR, LAMP_OVERFLOW_CATALOGUE, overflowVisible,
} from '../../cluster/chrome';
import { useLampStates } from '../../cluster/useLampStates';
import { SelfTestContext, SelfTestSweepContext } from '../../cluster/selfTest';
import { useScreenHandoff } from '../../cluster/useScreenHandoff';
import { useStartupSelfTest } from '../../cluster/useStartupSelfTest';
import { useSourceStatus } from '../../contexts/VehicleDataContext';
import EditModeLegend from './EditModeLegend';
import { useLayoutStore } from '../../hooks/useLayoutStore';
import { Settings, Activity } from 'lucide-react';

import { API_URL } from '../../apiUrl';

const GRID_SIZES = [0, 20, 40];

const WARNING_KEYS = [
  /* Four lamps left this row, each onto the gauge that measures the
   * same thing.
   *
   * The owner spotted the duplication from the car: "we have the fuel
   * having its own logo for fuel, but then there's a fuel light
   * that's kind of slowly flashing up at the top." Two warnings for
   * one fact, in two places, and the top one is the less informative
   * of the two - a lamp says something is wrong, the gauge says that
   * AND how wrong.
   *
   * With four NSX dials down the sides, each one can carry its own
   * state: the icon and the needle go amber or red on the same
   * thresholds the lamp used. So low fuel goes to the fuel dial, the
   * temperature lamp to the coolant dial, the oil pressure lamp to
   * the oil dial, and the battery lamp to the voltmeter - which is
   * how the NSX reads them too.
   *
   * What stays here is what has no gauge of its own: check engine,
   * service, brake and ABS. */
  /* Four, and only four.
   *
   * The owner's rule, once the gaps between the side gauges existed
   * to put things in: "we can have the four meaningful ones up top,
   * and then the ones that are either not really used or used
   * different times of days or whatever have you, can be on the
   * side."
   *
   * These four are the ones that mean something is wrong. The beams
   * and the ECU link moved down to the gaps: headlights are a status
   * you set, not a fault, and the link lamp reports where the
   * numbers come from rather than anything about the car. */
  'check_engine', 'maintenance',
  /* SRS IS GONE FROM THIS CAR'S ROW, and the reasoning is the
     honesty rule rather than a change of mind about where it looked
     best.
   
     A 1989 Accord has no airbags. Not "none fitted to this one" -
     the model never had them. So nothing on FRAN can ever feed that
     lamp, and a telltale that cannot light is not a telltale. The
     owner, working it out himself: "which dash has an airbag light?
     This car doesn't have airbags. I don't think it can have airbags
     at all because it's an '89."
   
     Drawing it faint, as an unmonitored lamp, was the right default
     when the signal merely had no wiring yet. It is the wrong answer
     for a signal the car cannot produce: that reads as "not watched"
     when the truth is "does not exist", and it costs a slot in a row
     where slots are the scarce thing.
   
     THE CATALOGUE ENTRY STAYS. The lamp, its icon and its severity
     are all correct for a car that has airbags, and this project may
     yet run on one. What has gone is this layout asserting that
     FRAN's restraints are being watched. If a source for it ever
     appears, putting it back is one line. */
  'brake_warning', 'abs_warning',
  /* Back beside the cog, where it had been long enough to look
     right. Seen on the Pi's own panel rather than over VNC, down in
     the gauge gap it read as out of place - the owner: "having it
     down there just seems a little off-putting... I've seen it for
     so long right next to the cog. It just seemed right."
     
     It is the one lamp that is not about the car, so sitting with
     the settings cog rather than among the faults is arguably where
     it belongs anyway. */
  'ecu_link',
];

/* Where the lamp row divides. Two and two now that four lamps have
   moved onto their gauges. */
/* Three and three. SRS takes the third slot on the left, so the two
   halves stay even with ecu_link back beside the cog on the right. */
/* Two left, three right.
 
   It was three and three with SRS on the left. Taking SRS out and
   leaving the split at three would have pulled the brake lamp
   across from the right to make up the number, shuffling three
   lamps to remove one. Dropping the split to two leaves every
   remaining lamp exactly where it has been, and the freed slot
   opens on the left, toward the centre - which is where the owner
   asked for it: "move the lamps on that side down to fill in that
   space, and to free up a slot going towards the center." */
const LAMP_SPLIT = 2;

/* Where the turn arrows sit, vertically.
 *
 * The owner wants them "horizontal with the gear selection, but
 * basically almost touching the gauges" - level with the gear
 * readout rather than halfway down the dials, and hard up against
 * each pod.
 *
 * Expressed as the centre line they sit on, not as a top margin,
 * because a top margin would need the arrow's own height and that
 * is a second number to get wrong. A box of twice this height,
 * anchored to the top of the row with its content centred, puts the
 * arrow on this line whatever size the arrow is. */
const ARROW_CENTRE_Y = 200;

/* The overflow slots, inboard of the fixed lamps.
 *
 * The owner: "have them light up that empty space between the RPM,
 * the shift lights, and like in that little void. Because I think
 * we can add maybe about four more on both sides."
 *
 * Same catalogue Track reads, so the two clusters cannot end up
 * disagreeing about which lamps exist. Every one of these is body
 * electrical and none of it is wired yet.
 *
 * What draws is decided by overflowVisible, which is a stricter
 * rule than the fixed eight get. A dark slot among the eight says
 * "I am watching this and it is fine", and that is worth the space.
 * A dark slot here would say the same about a sender that is not
 * connected - so an unavailable overflow lamp draws nothing at all,
 * and the row looks exactly as it did before.
 *
 * Against the simulator they do draw, because it reports every
 * field including the body ones. Against the CAN source on the Pi
 * they will not, until the loom lands - which is the behaviour that
 * matters and the one Track already has.
 *
 * The slots fill toward the centre as the wiring arrives, one at a
 * time, and the void takes as many as get defined. */
/* Four lamps a side, counting the fixed ones.
 *
 * The owner asked for five once the pencil freed the corner: "we can
 * add one more telltale light on both sides. Which will be five on
 * both sides."
 *
 * Five does not fit, and the reason is worth writing down because it
 * is not obvious: the overflow slots fill INWARD, toward the centre,
 * and the pencil was OUTBOARD. Removing it freed 160px at the far
 * right where no slot grows. It bought a tidier corner and no lamps.
 *
 * Measured at 1920x720 after #228, with the widest lamp box - 118px
 * for CHECK ENGINE, since the words set the width:
 *
 *   right  fixed lamps start x1310, shift bar ends x1094
 *          one slot  -> x1176   clear
 *          two slots -> x1042   52px INSIDE the shift bar
 *
 *   left   fixed lamps end x418, shift bar starts x826
 *          two slots   -> x686  clear by 140
 *          three slots -> x820  clear by 6, which is not clearance
 *
 * So four a side, which is two overflow each and comfortable on
 * both. A fifth on the right is still possible, but only by filling
 * OUTWARD into the corner the pencil left - a second fill direction,
 * not a bigger number. Worth doing when there is a fifth lamp to put
 * there; not worth doing speculatively.
 *
 * The cap is a SIDE TOTAL rather than an overflow count on purpose.
 * The five fixed warning keys split two/three, so a flat "2 overflow
 * each" would read as symmetrical and silently make the sides four
 * and five. */
const LAMPS_PER_SIDE = 4;

const overflowRoom = (half) => LAMPS_PER_SIDE - (
  half === 'left' ? LAMP_SPLIT : WARNING_KEYS.length - LAMP_SPLIT
);

/* The dial pod's box, and where the dial face actually sits inside
   it.
 *
 * The pod is square but the dial is a 240-degree arc, so the face
 * does not fill it - measured off the rendered pod at this size, the
 * face starts 13px down and is 401px tall. Expressed as fractions so
 * they follow POD_SIZE rather than having to be re-measured.
 *
 * The side gauges use this to span the big dial: top one level with
 * the top of the face, bottom one level with the bottom, which is
 * how the NSX spaces them. They were stacked close together in the
 * middle and the owner spotted it straight away. */
const POD_SIZE = 560;
const FACE_TOP_FRAC = 0.0232;
const FACE_H_FRAC = 0.716;
const FACE_TOP = Math.round(POD_SIZE * FACE_TOP_FRAC);
const FACE_H = Math.round(POD_SIZE * FACE_H_FRAC);
const FACE_BOTTOM_PAD = POD_SIZE - FACE_TOP - FACE_H;


const AALogoIndicator = ({ visible, onStop }) => {
  if (!visible) return null;
  return (
    <button
      data-testid="aa-stop-btn"
      onClick={onStop}
      className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-white/5 transition-colors"
      title="Stop Android Auto"
    >
      <svg width="20" height="20" viewBox="-0.72 -0.72 25.44 25.44" fill="none">
        <path d="M12 0c-.6 0-1.11.32-1.39.8L.48 18.4a1.6 1.6 0 0 0 1.39 2.4h2l7.7-13.58.43-.77 8.13 14.35h2a1.6 1.6 0 0 0 1.39-2.4L13.39.8A1.6 1.6 0 0 0 12 0zm0 7.47l-9.07 16 .54.53L12 20.8l8.53 3.2.54-.53z" fill="#22C55E" />
      </svg>
      <span style={{ fontFamily: "'Orbitron', sans-serif", fontSize: 9, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#22C55E' }}>AA ACTIVE</span>
    </button>
  );
};

/* Grid Overlay */
const GridOverlay = ({ gridSize }) => {
  if (!gridSize || gridSize <= 0) return null;
  return (
    <div className="absolute inset-0 pointer-events-none z-[5]" data-testid="grid-overlay">
      <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="grid" width={gridSize} height={gridSize} patternUnits="userSpaceOnUse">
            <path d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`} fill="none" stroke="rgba(6,182,212,0.08)" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>
    </div>
  );
};

/* A lamp, and under the ECU link one, the word. Track prints it
 * centred under its lamp; this keeps them the same.
 *
 * Defined at module level, not inside Dashboard's render. A
 * component declared in a render body is a new type on every
 * render, so React unmounts and remounts it each time - which on a
 * dash updating ten times a second means this lamp was being torn
 * down and rebuilt ten times a second, losing any transition with
 * it. */
const LampWithWord = ({ warnKey, signals, ecuLit, ecuLabel }) => (
  warnKey === 'ecu_link' ? (
    <div className="flex flex-col items-center">
      <WarningLight type="ecu_link" active={ecuLit} />
      {ecuLabel && (
        <span
          className="font-orbitron"
          style={{
            fontSize: 11, letterSpacing: 1.5, marginTop: -2,
            color: TONE_COLOR[ecuLabel.tone] || '#F59E0B',
          }}
          data-testid="ecu-link-label"
        >
          {ecuLabel.text}
        </span>
      )}
    </div>
  ) : (
    <WarningLight type={warnKey} active={signals[warnKey]} />
  )
);

/*
 * The gap between each column's two small gauges.
 *
 * Dead space until now - 142px wide and 151px tall on each side,
 * between coolant and oil on the left, fuel and battery on the
 * right. The owner spotted it as the fix for the top row running out
 * of room: "we can add some lamps in between the gauges, the smaller
 * gauges. We can add maybe one or two between them."
 *
 * STACKED, NOT SIDE BY SIDE, AND THAT IS WHY THE WORDS SURVIVED
 *
 * Side by side, two lamps have 63px each, which after padding is
 * 39px of word - about four characters at the size the top row uses.
 * FOG and DOOR fit; BRAKE, AIRBAG and SEATBELT do not. The way out
 * looked like shrinking the symbols to make room, and the owner
 * suggested exactly that.
 *
 * Measuring it says otherwise: the limit is the TEXT, not the
 * symbol, and shrinking text that is already 10px to fit two across
 * lands around 1.2mm of cap height on this panel - which is not
 * readable at arm's length, in a place whose whole purpose is a
 * glance.
 *
 * Stacked, one lamp is 67px tall and the gap is 151, so two fit with
 * five to spare at FULL symbol and FULL text size, with the whole
 * 142px of width for the word. Nothing had to shrink. The side-by-
 * side arrangement was the constraint, not the words.
 *
 * Two per side, because a third does not fit and because these are
 * meant to be glanced at rather than read down a list.
 */
const GAUGE_GAP_PER_SIDE = 2;

/*
 * Which lamps belong here.
 *
 * The owner's rule, when it still looked like these would be
 * wordless: "make the ones that go there basically easily
 * noticeable in terms of like it's a familiar light. That everyone
 * should know" - because "if you use something like a weird symbol
 * that isn't really common... people not knowing what that check
 * light means. They're just kind of staring at it."
 *
 * The words fit after all, so that rule is no longer load-bearing.
 * It is kept anyway as the tie-breaker: a lamp that reads at a
 * glance belongs beside the gauges, and one that needs reading
 * belongs in the top row where there is space to read it.
 *
 * His own shortlist, with what is already placed struck off: "oil is
 * already... battery, you already have that. And then seatbelt
 * works... or the SRS lights."
 *
 * Which leaves SRS. It has a live signal in airbag_warning and a
 * drawn symbol, it is severity 'stop' in the catalogue, and it is
 * currently displayed NOWHERE on this cluster - a stop-severity lamp
 * the backend reports and the dash does not show.
 *
 * Seatbelt is the other one he named and it is not here, because it
 * has neither a signal nor a drawn symbol yet. Listing it would draw
 * nothing and quietly claim the belt was being watched.
 */
/* Symbol only, no word, for the lamps in the gauge gaps that do not
   need one. Two 73px lamps plus ECU LINK's second line do not fit a
   151px gap; the beams give back 15px each by dropping a word nobody
   needs to read, since those two symbols are on every car ever
   built. */
const GAP_WORDLESS = new Set(['low_beam', 'high_beam']);

const GAUGE_GAP_CATALOGUE = [
  /* Both beams in the same gap, not one each side.
   *
   * The owner, looking at the real panel: "the two lights, I
   * believe, should be on the same side, not on separate sides,
   * because that kind of drifts your eyes apart if you look at
   * them." They are a pair - the same lamp in two states - and
   * reading one meant checking the far side of the dash for the
   * other.
   *
   * That leaves the right gap empty on purpose, with room for two.
   * It draws nothing while it waits. */
  { id: 'low_beam', half: 'left' },
  { id: 'high_beam', half: 'left' },
];

/*
 * The gap is 151px tall and a lamp is 67, so two fit with 12 between
 * them and five to spare. Reserving the full height, rather than
 * letting the row size itself to its contents, is what stops the
 * first lamp moving when a second one lights.
 *
 * Centred, a lone SRS sits in the middle of the gap and jumps upward
 * the moment anything joins it - a telltale that changes position
 * while you are driving, at the exact moment it has company because
 * something else has gone wrong. Anchored to the top, the first lamp
 * is in the same place whether it is alone or not.
 */
const GAUGE_GAP_H = 151;

/* Measured, not chosen. The tallest pairing is the right gap: a
   wordless beam at 56px and ECU LINK at 88px, because that one
   carries SIM, LIVE or STALE on a second line. 56 + 88 = 144, which
   leaves 7 of the 151 for the space between them. At the 12 this
   started on, the lower lamp ran 5px into the battery gauge. */
const GAUGE_GAP_SPACING = 7;

const GaugeGapSlots = ({ half, signals, ecuLit, ecuLabel }) => {
  /* Same resolver as the top row's overflow, for the same reason:
     WarningLight checks availability by the lamp's id, and a lamp
     whose id differs from its sender's name comes back unknown -
     which counts as available, so an unwired lamp would sit at full
     strength instead of going dark. */
  const states = useLampStates();
  const lamps = GAUGE_GAP_CATALOGUE
    .filter((l) => l.half === half && overflowVisible(states[l.id]))
    .slice(0, GAUGE_GAP_PER_SIDE);
  if (lamps.length === 0) return null;
  return (
    <div
      className="flex flex-col items-center justify-start"
      style={{ gap: GAUGE_GAP_SPACING, height: GAUGE_GAP_H }}
      data-testid={`gauge-gap-slots-${half}`}
    >
      {lamps.map((l) => (
        /* LampWithWord, not a bare WarningLight: ecu_link carries a
           sub-label under its symbol saying where the numbers come
           from - SIM, LIVE or STALE - and that text is most of the
           point of the lamp. Rendered plain, the label vanishes while
           the lamp still looks right. */
        GAP_WORDLESS.has(l.id) ? (
          <WarningLight key={l.id} type={l.id} active={states[l.id] === 'on'} hideWord />
        ) : (
          <LampWithWord
            key={l.id}
            warnKey={l.id}
            signals={signals}
            ecuLit={ecuLit}
            ecuLabel={ecuLabel}
          />
        )
      ))}
    </div>
  );
};

/* `clock` comes from App, which has passed it to every cluster all
   along. This one simply never used it, so the Default Layout has
   had no clock while Track has had one since it was built. */
export const Dashboard = ({ onOpenSettings, clock = '' }) => {
  /* The same settings the Track cluster reads, rather than 8000 and
   * 7000 written into the markup. The scale, the redline and the
   * VTEC colour were all literals here, so every one of those
   * controls worked on one cluster and silently did nothing on this
   * one - the #137 shape, which is the thing this layout keeps
   * being caught by. */
  const tach = useShiftPoints();
  const rpmLive = useSignalIsAvailable('rpm');
  const speedLive = useSignalIsAvailable('speed_mph');
  const tachTicks = tachNumerals(tach.maxRpm).map((n) => n.n);
  const vtecState = vtecIndicatorState(
    useVehicleSignal('vtec_active'),
    useSignalIsAvailable('vtec_active'),
  );
  const vtecColor = vtecLitColor(useSettingsSelector((st) => st.vtec_color));
  const { signals, isConnected } = useVehicleData();
  const { getWidgetTransform, updateWidget, resetLayout, layout, saveLayout } = useLayoutStore();

  const [editMode, setEditMode] = useState(false);
  const [preEditLayout, setPreEditLayout] = useState(null);
  const [gridSize, setGridSize] = useState(0);

  const enterEditMode = useCallback(() => {
    setPreEditLayout({ ...layout });
    setEditMode(true);
  }, [layout]);

  const saveAndExit = useCallback(() => {
    setEditMode(false);
    setPreEditLayout(null);
  }, []);

  const cancelEdit = useCallback(() => {
    if (preEditLayout) saveLayout(preEditLayout);
    setEditMode(false);
    setPreEditLayout(null);
  }, [preEditLayout, saveLayout]);

  const handleReset = useCallback(() => { resetLayout(); }, [resetLayout]);

  /* Entering edit mode comes from the Cluster tab now. Leaving it is
     still on the dash, in EditModeLegend, which already carries Save,
     Reset and Cancel - a mode you can enter but not obviously leave
     would be worse than the stray tap this removes. */
  useEffect(() => onEditLayoutRequest(enterEditMode), [enterEditMode]);

  const toggleGrid = useCallback(() => {
    setGridSize(prev => {
      const idx = GRID_SIZES.indexOf(prev);
      return GRID_SIZES[(idx + 1) % GRID_SIZES.length];
    });
  }, []);

  /* THE AA MARK FOLLOWS THE PHONE, NOT THE EMULATOR.
   
     This polled /api/dhu/status, which is the Desktop Head Unit -
     the development emulator. On the car there is no DHU, so the
     mark by the settings cog never appeared however connected the
     phone was, while the lower zone's button (on the real handoff
     state) did. The owner, looking at the dash with Android Auto
     playing: "the Android Auto logo is not up near the settings
     gauge where it's usually supposed to be."
   
     Two indicators for one fact, reading two different sources, and
     the one in the obvious place was wired to the one that is never
     true on the hardware. It reads the handoff now, which is what
     everything else on this dash means by Android Auto.
   
     dhuRunning stays for the emulator's own controls in settings -
     it is a real thing, just not this one. */
  const aaHandoff = useScreenHandoff();
  const aaActive = aaHandoff.state === 'background' || aaHandoff.state === 'foreground';

  // DHU state
  const [dhuRunning, setDhuRunning] = useState(false);
  React.useEffect(() => {
    const poll = async () => {
      try {
        const res = await fetch(`${API_URL}/api/dhu/status`);
        const data = await res.json();
        setDhuRunning(data.status === 'running');
      } catch { /* */ }
    };
    poll();
    const interval = setInterval(poll, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleStopAA = useCallback(async () => {
    try {
      await fetch(`${API_URL}/api/dhu/stop`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      setDhuRunning(false);
    } catch { /* */ }
  }, []);

/* The background, and it no longer watches your speed.
 *
 * It used to blend toward red from 85mph, reaching full red at 120.
 * The owner's objection, and it is the right one: a calm layout
 * should not put on a show because of how fast you are going. The
 * instruments say the speed. The furniture does not need to agree
 * with them.
 *
 * Two things came out with it.
 *
 * It was a per-frame cost nobody was buying anything with - a
 * full-viewport radial gradient recomputed on every speed sample, at
 * roughly 14Hz, on a Pi that gives up frames to cheaper things.
 *
 * And it was BROKEN with no ECU attached, which is the bench state
 * and the state this car is in today. `speed` is undefined with
 * nothing on the bus; `undefined <= 85` is false, so it took the red
 * branch, and every channel came out `Math.round(43 + 18 * NaN)`.
 * The element was being handed `rgb(NaN,NaN,NaN)` - invalid CSS, and
 * invalid CSS is simply dropped. Nobody noticed because the result
 * looks like a plain dark background, which is what it should have
 * been all along.
 *
 * So: one constant. The same gradient the under-85 branch returned,
 * which is the one that was correct the whole time. */
const BG_GRADIENT =
  'radial-gradient(ellipse 90% 100% at 50% 35%, #2B2B2B 0%, #101010 25%, #000000 100%)';

  /* Brightness, which this cluster has never honoured.
   *
   * `dimStyle` has existed in lib/brightness.js the whole time and
   * was read only by Track - the sixth instance of a setting wired to
   * one cluster. The slider said it dimmed the dash; on the Default
   * Layout it did nothing at all.
   *
   * Applied through the SAME helper rather than a second
   * `filter: brightness()` written out here, so the two clusters
   * cannot drift on what 40% means. It returns undefined at 100, not
   * brightness(1), because an identity filter still promotes the
   * element onto its own compositing layer for no benefit.
   *
   * The warning lights are rendered OUTSIDE this, below. A telltale
   * that fades with the cluster is a safety regression, which is the
   * whole reason #134 moved the dim off <html> in the first place. */
  const dim = dimStyle(useSettingsSelector((st) => st.brightness)) || {};

  /* The speedometer's scale, from the stored mph setting and whichever
     unit the dash is showing. See cluster/speedoScale.js for why the
     km/h dial counts to a round number rather than to 257.5. */
  const speedo = speedoScale(
    useSettingsSelector((st) => st.speedo_max), useUnit('speed'),
  );

  /* The ECU link lamp and its word, both from the helpers Track
     reads. ecuLinkState says whether the lamp is lit; ecuLinkLabel
     says what to print under it, and returns null for a mode it
     does not recognise rather than guessing - printing LIVE beside
     numbers whose origin cannot be named is the lie the lamp exists
     to prevent. */
  const sourceStatus = useSourceStatus();
  const ecuLit = ecuLinkState(sourceStatus) !== 'off';
  const ecuLabel = ecuLinkLabel(sourceStatus);

  /* The warning printed across the speedometer's face.
   *
   * The speedometer and not the tachometer, because of what the fade
   * costs on each. On the speedo it hides a repeat - the big digital
   * speed is already up in the top stack - whereas the tach's own
   * centre carries the rpm figure, which appears nowhere else. Fading
   * that one would take a reading off the cluster to print a message,
   * which is the trade this design exists to avoid. */
  const gaugeNotice = useGaugeNotice(signals);
  /* The startup self-test. Runs once per mount of the cluster, which
     is once per key-on, because App only mounts this after the boot
     screen hands over. */
  const selfTest = useStartupSelfTest();

  // Shorthand for editable props
  const ep = (id, label) => ({
    id, label, editing: editMode, transform: getWidgetTransform(id),
    onUpdate: updateWidget, gridSize: editMode ? gridSize : 0,
  });

  return (
   /* Everything the cluster draws sits inside the self-test flag, so
      WarningLight picks it up wherever it is rendered from - the top
      row, both overflow halves, and the slots between the side
      gauges - without any of them having to be told. */
   <SelfTestContext.Provider value={selfTest.active}>
    {/* The sweep reaches the shift lights here. The Default
        Layout carried only the boolean until now, because
        nothing on it needed the fraction - its needles are
        driven by refs the hook already holds. */}
    <SelfTestSweepContext.Provider value={selfTest.subscribeSweep}>
    <div className="relative w-full h-full overflow-hidden" data-testid="dashboard" data-self-test={selfTest.active ? 'on' : 'off'}>
      {/* Background */}
      <div className="absolute inset-0" style={{ background: BG_GRADIENT, ...dim }} data-testid="dashboard-bg" />

      {/* The red bar across the top is gone from this layout.
          It said CHECK ENGINE in a full-width band at the same
          moment the speedometer said "Engine management problem"
          with the symbol over it - the same fault announced twice,
          and the louder of the two was the one the owner had just
          called too in-your-face. None of Honda's clusters carry
          such a bar; the message lives in the dial.

          Nothing is hidden by this. The telltale still lights on the
          band, the dial now carries the symbol and the words, and
          the two faults that mean stop the car say so in the notice
          itself. The banner was the only one of those four channels
          that could not say WHICH fault had fired without reading
          its own list, and the only one that never checked whether
          anything was monitoring the signal it shouted about.

          The component is still there and still tested; put this
          line back to restore it. */}

      {/* Edit mode overlay tint */}
      {editMode && <div className="absolute inset-0 z-10 pointer-events-none" style={{ background: 'rgba(0,0,0,0.15)', border: '2px solid rgba(59,130,246,0.3)' }} />}
      {editMode && <GridOverlay gridSize={gridSize} />}

      {/* Top-right: AA logo + status + edit + settings */}
      <div className="absolute top-4 right-4 z-40 flex items-center gap-3">
        <AALogoIndicator visible={aaActive} onStop={handleStopAA} />

        {/* The pencil is gone from here. It sat one stray thumb away
            from edit mode on a touchscreen in a car - which is how a
            1.14 scale ended up saved on the dials and rode through
            every update looking like a rendering bug - and the row
            of telltales above is padded to clear it, so it was
            costing a lamp's worth of space as well.

            Settings > Cluster > Edit layout now. Save, Reset and
            Cancel are still on the dash in EditModeLegend. */}

        <button onClick={onOpenSettings} className="touch-btn p-3 rounded-lg hover:bg-white/5 transition-colors" data-testid="settings-btn">
          <Settings size={22} className="text-zinc-400 hover:text-white transition-colors" />
        </button>
      </div>

      {/* Offline warning */}
      {!isConnected && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 bg-red-900/80 border border-red-500/50 rounded-lg px-4 py-2 backdrop-blur-sm">
          <p className="text-red-200 text-sm font-medium">Backend Offline</p>
          <p className="text-red-300/70 text-xs">Check: sudo systemctl status frank-backend</p>
        </div>
      )}

      {/* Everything except the telltales, dimmed. */}
      <div className="absolute inset-0" style={dim} data-testid="dashboard-dimmed">
        {/* ─── TOP CENTER ───
         *
         * Starts below the telltale row now rather than at top-0.
         * The 72px speed readout was being clipped by the top edge
         * even before the lamps moved up there - visible in any
         * screenshot of this layout. */}
        {/* The top centre stack.
          *
          * pointer-events-none on the box, auto on each child.
          *
          * It is left-0 right-0 so its contents centre on the panel,
          * which makes it a 1920x257 box even though what you can
          * see is a narrow column up the middle. With z-20 that
          * invisible box sat over everything in the top quarter of
          * the panel at every x - and in edit mode it swallowed the
          * drag on whatever was under it. The owner found it from
          * the car: "two of the gauges weren't able to be moved...
          * the coolant and the fuel gauge" - the top gauge of each
          * side column, both of which live above y=257. Oil and
          * battery sit below it and dragged fine, which is what made
          * it look like a problem with those two gauges rather than
          * with this box.
          *
          * A full-bleed wrapper that exists only to position its
          * children should never be the thing a click lands on. */}
        <div className="absolute top-0 left-0 right-0 z-20 flex flex-col items-center pt-2 pointer-events-none">
          <div className="pointer-events-auto">
            <EditableWidget {...ep('shift-lights', 'Shift Lights')}>
              <ShiftLightsBar className="mb-2" />
            </EditableWidget>
          </div>

          <div className="pointer-events-auto">
            <EditableWidget {...ep('digital-speed', 'Speed')}>
              <DigitalSpeed className="mb-1" />
            </EditableWidget>
          </div>

          <div className="pointer-events-auto">
            <EditableWidget {...ep('gear-display', 'Gear')}>
              <GearDisplay />
            </EditableWidget>
          </div>
        </div>

        {/* The bottom strip: notifications and the lower-priority
          apps, keeping the middle clear for navigation and the car.
          It reuses Track's own lower zone rather than redrawing it,
          so the two clusters agree rather than resembling each
          other. */}
      <DefaultLowerZone clock={clock} />

      {/* ─── GAUGES + INFO (middle area) ─── */}
        <div className="absolute inset-0 flex items-center justify-between px-6">
          {/* Left info gauges */}
          <div
            className="flex flex-col items-center justify-between shrink-0"
            data-testid="side-gauges-left"
            style={{ height: POD_SIZE, paddingTop: FACE_TOP, paddingBottom: FACE_BOTTOM_PAD }}
          >
            <EditableWidget {...ep('coolant', 'Coolant')}>
              <CoolantGauge />
            </EditableWidget>

            <GaugeGapSlots half="left" signals={signals} ecuLit={ecuLit} ecuLabel={ecuLabel} />

            <EditableWidget {...ep('oil-pressure', 'Oil Pressure')}>
              <OilPressureGauge />
            </EditableWidget>
          </div>

          {/* Tachometer */}
          <EditableWidget {...ep('tachometer', 'Tachometer')}>
            <div style={{ width: POD_SIZE, height: POD_SIZE }}>
              <GaugePod
                id="tach"
                value={signals.rpm}
                live={rpmLive}
                needleRef={selfTest.tachNeedle}
                max={tach.maxRpm}
                ticks={tachTicks}
                unit="x1000r/min"
                redlineStart={tach.redline}
                /* The rpm figure belongs on the dial, below the
                   needle and above the x1000r/min label - which is
                   where the owner asked for it and where a factory
                   cluster puts it. It used to be a separate widget
                   floating in the gap between the two pods, and once
                   the telltales moved to the top it collided with the
                   GEAR label, because it is a sibling of the gauges
                   rather than of the centre column and so did not
                   move with it. */
                showDigitalValue
                vtecState={vtecState}
                vtecColor={vtecColor}
              />
            </div>
          </EditableWidget>

          {/* The centre channel.
           *
           * Reserved width rather than whatever is left over. The
           * column that runs down the middle - speed, gear, turn
           * arrows - is positioned absolutely and takes no part in
           * this flex row, so the two pods used to be held apart only
           * by the RPM widget that happened to sit between them.
           * Moving that readout onto the tach face let the gauges
           * close up until the tach's 7 and 8 were drawn through the
           * gear numerals. 200px is the gear display at its widest
           * plus room either side. */}
          {/* The turn arrows, as flex items rather than fixed pixels.
           *
           * They were positioned absolutely, in panel coordinates
           * measured from the panel edge - and twice now the dials
           * have moved and left the arrows drawn across a dial face.
           * First when the dials were pushed to the shoulders, then
           * again when the side gauges changed width.
           *
           * Sitting them in the row removes the number entirely.
           * They are inboard of each dial and hug it because that is
           * where the row puts them, whatever the dials do next. */}
          <div
            className="shrink-0 pl-1 self-start flex items-center"
            style={{ height: ARROW_CENTRE_Y * 2 }}
            data-testid="turn-arrow-left-slot"
          >
            <EditableWidget {...ep('turn-left', 'Left Arrow')}>
              <TurnArrow direction="left" active={signals.turn_left} />
            </EditableWidget>
          </div>

          {/* The centre, and it takes whatever is left.
           *
           * It was a fixed 200px, which is what the two dials happened
           * to leave between them. 200px holds a gear readout and
           * nothing else - not turn-by-turn, and certainly not a car
           * drawn well enough to show which door is open.
           *
           * flex-1 instead, with the dials pushed out to the
           * shoulders and the bar gauges outboard of them. Same dials,
           * same size, roughly three times the middle. This is what
           * "bigger gauges give more room in the centre" means: not
           * that the dials make room, but that moving them apart
           * does. */}
          <div className="flex-1" aria-hidden="true" />

          <div
            className="shrink-0 pr-1 self-start flex items-center"
            style={{ height: ARROW_CENTRE_Y * 2 }}
            data-testid="turn-arrow-right-slot"
          >
            <EditableWidget {...ep('turn-right', 'Right Arrow')}>
              <TurnArrow direction="right" active={signals.turn_right} />
            </EditableWidget>
          </div>

          {/* Speedometer */}
          <EditableWidget {...ep('speedometer', 'Speedometer')}>
            <div style={{ width: POD_SIZE, height: POD_SIZE }}>
              {/* Scale, numerals, value and label all come from the
                  one call, so they cannot disagree. Before this the
                  dial was hardcoded to 160, ticks every 20, labelled
                  mph - so switching the dash to km/h left the
                  speedometer reading mph under an mph label while
                  every other gauge changed. */}
              <GaugePod
                id="speedo"
                value={speedo.toDial(signals.speed_mph)}
                live={speedLive}
                needleRef={selfTest.speedoNeedle}
                max={speedo.max}
                ticks={speedo.ticks}
                unit={unitLabel('speed', speedo.unit).toLowerCase()}
                notice={gaugeNotice}
              />
            </div>
          </EditableWidget>

          {/* Right info gauges */}
          <div
            className="flex flex-col items-center justify-between shrink-0"
            data-testid="side-gauges-right"
            style={{ height: POD_SIZE, paddingTop: FACE_TOP, paddingBottom: FACE_BOTTOM_PAD }}
          >
            <EditableWidget {...ep('fuel', 'Fuel')}>
              <FuelGauge />
            </EditableWidget>

            <GaugeGapSlots half="right" signals={signals} ecuLit={ecuLit} ecuLabel={ecuLabel} />

            <EditableWidget {...ep('battery', 'Battery')}>
              <BatteryGauge />
            </EditableWidget>
          </div>
        </div>

      </div>

      {/* ─── BOTTOM: MIL Warning lights ───
          OUTSIDE the dimmed container, deliberately. A warning lamp
          that fades with the rest of the cluster is a safety
          regression - the same reason Track holds its lamp band
          outside its two dimmed groups, and the reason #134 took the
          dim off <html> to begin with.

          It is absolutely positioned against the same relative root,
          so moving it out of that container changes nothing about
          where it sits.

          Still inside the dim: the turn arrows, which sit in the
          normal flow of the centre column and cannot be hoisted
          without moving them. They are indicators rather than fault
          lamps, so the cost is small - and the layout pass relocates
          the whole telltale row to the top anyway, which is when they
          should come out properly. */}
      {/* The telltale row, across the top.
       *
       * It sat along the bottom, which is not where a cluster puts
       * its warning lamps - they go in the top band, in the driver's
       * upper field of view, above the dials rather than below them.
       * Moving it also frees the whole bottom band, which is the only
       * space on a twin-ring layout wide enough for the car graphic.
       *
       * Still outside the brightness dim: a telltale that fades with
       * the cluster is a safety regression, which is why #134 took
       * the dim off <html> to begin with. */}
      {/* Same shape as the stack above: full-bleed, stacked, and
          purely for position. Nothing editable sits under it today,
          but it is the same trap one layout change away. */}
      {/* Hard against the top, because the labels were landing on
          the dials.
          
          Measured rather than eyeballed: the words sat at y73-88 and
          the tach's outer ring reaches y96 at the x where HEADLIGHTS
          sits, so there were eight pixels between a word and a gauge
          arc. Not an overlap, which is why it survived - but it read
          as cramped, which is what the owner saw: "they're almost
          clipping the gauges."
          
          Twelve pixels is all this row owns. Everything below it -
          the 8px padding, the 46px glow box, the 6px gap above the
          word - lives in WarningLight, which Track draws too, and
          the padding is also what every saved widget position in
          frank-dash-layout was measured against. Trimming any of it
          to buy room here would move Track's lamps and shift saved
          layouts sideways for a cosmetic fix on one cluster. */}
      <div
        className="absolute top-0 left-0 right-0 z-20 pointer-events-none"
        data-testid="dashboard-telltales"
      >
        {/* Split into halves, the way Track's lamp band is.
         *
         * The owner's reason is the one that matters: "keeping them
         * universal won't have you looking for the damn lights." A
         * driver who switches cluster should not have to re-learn
         * where the check-engine lamp lives. Seven lamps go three
         * left and four right, which is where they land on Track.
         *
         * Splitting also opens the top centre, which is where the
         * shift bar, the speed and the gear now sit. */}
        {/* Padded clear of the status cluster on the right - LIVE,
            the edit pencil and the settings cog live up there, and
            symmetric padding ran BRAKE and ABS straight through
            them. */}
        <div className="flex items-start justify-between pl-16 pr-56">
          <div className="flex items-start" style={{ gap: '16px' }}>
            {WARNING_KEYS.slice(0, LAMP_SPLIT).map((warnKey) => (
              <EditableWidget key={warnKey} {...ep(`warn-${warnKey}`, warnKey.replace(/_/g, ' '))}>
                <LampWithWord
                  warnKey={warnKey}
                  signals={signals}
                  ecuLit={ecuLit}
                  ecuLabel={ecuLabel}
                />
              </EditableWidget>
            ))}
          </div>
          <div className="flex items-start" style={{ gap: '16px' }}>
            {WARNING_KEYS.slice(LAMP_SPLIT).map((warnKey) => (
              <EditableWidget key={warnKey} {...ep(`warn-${warnKey}`, warnKey.replace(/_/g, ' '))}>
                <LampWithWord
                  warnKey={warnKey}
                  signals={signals}
                  ecuLit={ecuLit}
                  ecuLabel={ecuLabel}
                />
              </EditableWidget>
            ))}
          </div>
        </div>
      </div>

      {/* Edit Mode Legend */}
      {editMode && (
        <EditModeLegend
          onSave={saveAndExit}
          onReset={handleReset}
          onCancel={cancelEdit}
          gridSize={gridSize}
          onToggleGrid={toggleGrid}
        />
      )}
    </div>
    </SelfTestSweepContext.Provider>
   </SelfTestContext.Provider>
  );
};

export default Dashboard;
