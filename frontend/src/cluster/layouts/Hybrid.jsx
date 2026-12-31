import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { SelfTestContext, SelfTestSweepContext,
  SELF_TEST_SETTLE_MS, SELF_TEST_SWEEP_STEP_MS } from '../selfTest';
import { useStartupSelfTest } from '../useStartupSelfTest';
import {
  CRESCENT, SWOOP_Y, crescentCell, crescentNumeral, cellsLit, crescentThickness,
  redlineFromCell, shiftSegments, economyMix, SHIFT, arcPath,
} from '../geometry';
import {
  COLORS, FONT_UI, FONT_NUM, cellColor, vtecLitColor, SHIFT_COLORS,
} from '../theme';
import { vtecIndicatorState, mixHex } from '../markerState';
import {
  tachMax, tachNumerals, numeralIsRedline, shiftPoints as resolveShiftPoints,
  shiftTier, shiftFill, shiftCellFill, shiftFlashOpacity,
} from '../tachScale';
import {
  Defs, LampBand, EdgeGauges, LowerZone, DataGrid, TripBlock, MediaSlot, SettingsCog,
  NotificationSlot,
  AndroidAutoButton,
} from '../chrome';
import { useSmoothedSignal } from '../useSmoothedSignal';
import { useOdometer } from '../useOdometer';
import { convert, distanceUnitForSpeed, formatValue, unitLabel } from '../../lib/units';
import { useUnit } from '../../lib/useUnit';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { gearSlots, GEAR_COUNT_DEFAULT } from '../gearStack';
import { dimStyle } from '../../lib/brightness';
import { useNavigation } from '../useNavigation';
import { useSimulatedNotifications } from '../useSimulatedNotifications';
import { NOTICE_DIM, NOTICE_FADE_MS } from '../notifications';
import { useMedia } from '../useMedia';
import { useScreenHandoff } from '../useScreenHandoff';
import { takeScreen } from '../takeScreen';
import { NavGuidance } from '../NavGuidance';
import { useLampStates } from '../useLampStates';
import { readoutSlots, readoutPositions } from '../readouts';
import { useReadoutItems } from '../useReadoutItems';
import { useVehicleSignal, useSignalIsAvailable } from '../../contexts/VehicleDataContext';

const DASH = '- - - -';

/* The red line, and the valley the speed sits in. */
const SWOOP = 'M 262 342 L 775 342 C 812 342 808 452 845 452 '
  + 'L 1075 452 C 1112 452 1108 342 1145 342 L 1660 342';

// Temperature conversion used to live here, hardcoded to Fahrenheit.
// It moved to lib/units.js, which every readout now shares - this was
// the site that actually put a unit on the cluster, so a units setting
// that did not reach it did nothing visible at all.

/* Backend convention: -1 reverse, 0 neutral, 1..n forward. It returns
 * the last known gear rather than inventing one mid-shift, so there is
 * nothing to guard against here beyond a missing signal. */
const gearLabel = (g) => {
  if (!Number.isFinite(g)) return '-';
  if (g === 0) return 'N';
  if (g === -1) return 'R';
  return String(g);
};

/* The shift animation: a strip of gears that slams sideways.
 *
 * The whole row moves right to left on an upshift, so the next gear
 * arrives in the centre and the one you just left slides out. The
 * numbers either side are ghosts - barely there at rest, and only
 * really visible as they move. That is the point of them: they make
 * the motion legible without ever competing with the gear you are in.
 *
 * Why a strip rather than a glyph that swaps: a shift is one of the
 * few things on this dash you want confirmed without looking straight
 * at it, and travel across the periphery is noticed where a changed
 * digit is not.
 *
 * SHIFT_MS is short and the easing is brutal on purpose. The number
 * covers most of the distance almost at once and then stops dead,
 * which is what reads as a slam. A symmetrical ease glides, and a
 * glide is the opposite of the thing wanted here.
 */
const SHIFT_MS = 170;

/* Gears the strip can show: reverse, neutral, then forward gears.
 * A six-speed that is really a five just never reaches the last slot. */
/* Where neutral sits in the strip, which is fixed however many
   forward gears the car has: reverse, then neutral, then 1..n. The
   strip used to be a literal [-1, 0, 1, 2, 3, 4, 5, 6] here, so a
   five-speed carried a phantom sixth slot nothing could reach. */
const GEAR_NEUTRAL_SLOT = 1;
const GEAR_LABELS = { '-1': 'R', 0: 'N' };

/* Tight and faint, because there is not much room. +R sits at x=1688
 * and the fuel gauge starts at 1856, so a wide pitch walks a ghost
 * straight into both - the first attempt put a 3 directly under the
 * +R label.
 *
 * The ghosts earn their place only while the strip is moving, and
 * slotOpacity brightens them as they approach the centre. At rest
 * they are meant to be findable rather than readable: enough to say
 * there is a strip here, not enough to compete with the gear you are
 * actually in. */
const GEAR_PITCH = 84;
const GHOST_SCALE = 0.33;
const GHOST_OPACITY = 0.07;

/* The strip's centre, where the active gear comes to rest. Fixed
 * rather than measured: every slot is anchored middle, so unlike the
 * old right-anchored single glyph the centre does not move with the
 * width of the numeral. */
const GEAR_CX = 1630;
const GEAR_CY = 283;

const gearSlotX = (i) => GEAR_CX + (i - GEAR_NEUTRAL_SLOT) * GEAR_PITCH;
const gearSlotLabel = (g) => (g in GEAR_LABELS ? GEAR_LABELS[g] : String(g));

/* Hard out. Most of the travel happens in the first fifth of the time
 * and then it arrives and stops. */
const easeSlam = (u) => (u >= 1 ? 1 : 1 - 2 ** (-11 * u));

/* How present a slot is, by its distance from the centre in slots.
 * Ghosts fade to nothing by two slots out, so nothing ever reaches
 * the mode label or the fuel gauge at a visible opacity. */
const slotOpacity = (d) => {
  if (d <= 1) return GHOST_OPACITY + (1 - GHOST_OPACITY) * (1 - d) ** 2;
  if (d >= 2) return 0;
  return GHOST_OPACITY * (2 - d);
};
const slotScale = (d) => (d >= 1 ? GHOST_SCALE : GHOST_SCALE + (1 - GHOST_SCALE) * (1 - d));

/**
 * The S2000 crescent over an FL5 valley.
 *
 * Nothing in here is driven by React state. The crescent, the shift
 * lights and the speed are all written straight into the DOM from one
 * animation loop; the component itself renders once and then holds
 * still. See useSmoothedSignal for why.
 */
const Hybrid = ({ mode = '+R', clock = '', onOpenSettings }) => {
  /* The startup self-test, the same one the Default Layout runs.
   *
   * It shipped wired to one cluster in #233, so switching layouts
   * skipped the bulb check entirely - the owner's point about fixes
   * landing on both: "make sure that the things that we're fixing...
   * are actually being fixed across layouts."
   *
   * Bulb check only here, and that is not a shortcut. This cluster
   * has no needles to sweep: speed is a digital readout and the
   * coolant and fuel markers travel an arc rather than pivoting. The
   * hook's needle refs go unused and its sweep loop finds nothing to
   * move, which is the honest shape of a self-test on a layout with
   * no needles - rather than inventing a sweep for something that
   * does not have one. */
  const selfTest = useStartupSelfTest();
  // Declared first, deliberately.
  //
  // These were originally further down the component, below the
  // useMemo and useCallback that read them. `const` is hoisted but
  // not initialised, so those closures hit the temporal dead zone and
  // the cluster threw "Cannot access 'shiftPoints' before
  // initialization" the instant it mounted - a black screen after a
  // boot sequence that completed normally.
  //
  // It compiled cleanly and every test passed, because nothing
  // rendered this component. See the smoke test added alongside this.
  //
  // The shift points are settings. This cluster used to ignore them:
  // the bar ran off hardcoded 4200-7000 in geometry.js while the
  // settings screen quietly configured the other cluster.
  //
  // Open question for the owner: the crescent's full scale is still
  // CRESCENT.maxRpm (8000), so a redline above that clamps to the top
  // cell rather than rescaling the dial. Rescaling would move every
  // tick label, which is a visual design decision rather than a bug.
  /* Three independent settings now. The dial's scale, the redline's
     start on that scale, and the shift lights - none of which reads
     the others. See cluster/tachScale.js for why they were split. */
  const maxRpm = tachMax(useSettingsSelector((s) => s.tach_max_rpm));
  const redlineRpm = useSettingsSelector((s) => s.redline_start);
  const shiftStart = useSettingsSelector((s) => s.shift_start);
  const shiftStage1 = useSettingsSelector((s) => s.shift_stage1);
  const shiftStage2 = useSettingsSelector((s) => s.shift_stage2);

  /* Seventh setting found reaching one cluster only.
   *
   * Settings offers a Style choice - "Classic, single orange-red bar"
   * against "Sequential, green through amber into red" - and only the
   * Default Layout ever read it. Track tiered its lamps by rpm stage
   * regardless, which IS the sequential look, while the stored default
   * is 'classic'. So out of the box the control was both ignored and
   * contradicted: everyone running the shipping cluster was looking at
   * sequential lights with Classic selected. */
  /* The forward gears this car actually has. A gear above the count
     is one the box does not have, so the strip has no slot for it and
     the readout shows nothing - see cluster/gearStack.js for why that
     catches only the detectable subset of a wrong gear. */
  const gearCount = useSettingsSelector((s) => s.gear_count) ?? GEAR_COUNT_DEFAULT;
  const slots = useMemo(() => gearSlots(gearCount), [gearCount]);

  const classicShiftLights =
    (useSettingsSelector((s) => s.shift_light_style) ?? 'classic') === 'classic';
  const shift = useMemo(
    () => resolveShiftPoints(
      { start: shiftStart, stage1: shiftStage1, stage2: shiftStage2 }, maxRpm),
    [shiftStart, shiftStage1, shiftStage2, maxRpm],
  );

  // Speed was the one quantity the units work missed: the big readout
  // printed raw mph and the label under it was the literal string
  // "mph", so the speed picker changed a stored value that nothing
  // read - the exact bug the units work existed to remove.
  //
  // Distance follows it rather than having a picker of its own,
  // because km/h with an odometer in miles is nobody's preference.
  const speedUnit = useUnit('speed');
  const distanceUnit = distanceUnitForSpeed(speedUnit);

  // Dimming lives here rather than on <html> so the lamp band can sit
  // outside it. Undefined at 100 rather than brightness(1): an identity
  // filter still promotes the group into its own compositing layer and
  // costs a full-surface GPU pass every frame for no picture.
  const dim = dimStyle(useSettingsSelector((s) => s.brightness));

  const cellEls = useRef([]);
  const cellColors = useRef([]);
  const shiftEls = useRef([]);
  const shiftColors = useRef([]);
  const shiftGroupEl = useRef(null);
  const shiftFlash = useRef(1);
  const speedEl = useRef(null);
  const railEl = useRef(null);

  // Every signal gets its availability asked for alongside its value.
  //
  // Number.isFinite() is not the same question. It asks whether there
  // is a number; availability asks whether the number means anything.
  // Those come apart in the case that matters most: CAN latches, the
  // car is running, and then the bus stops - ignition off, a connector
  // shaken loose on a bump. The backend keeps holding the last value
  // it saw, so every one of these stays a perfectly finite number.
  //
  // Until this, the tach and the speedo went to dashes - they were the
  // only two that asked - while the grid underneath carried on showing
  // the last coolant, oil pressure, intake and throttle readings. A
  // full set of plausible numbers for an engine that is not running,
  // sitting right beside two gauges correctly reporting nothing.
  //
  // That is the honesty rule's own failure case, so it is worth being
  // blunt about: a stale reading is a lie, and a confident one.
  const rpmLive = useSignalIsAvailable('rpm');
  const speedLive = useSignalIsAvailable('speed_mph');
  const mapLive = useSignalIsAvailable('map_kpa');
  const coolantLive = useSignalIsAvailable('coolant_temp_c');
  const fuelLive = useSignalIsAvailable('fuel_pct');
  const gearLive = useSignalIsAvailable('gear');
  const vtecLive = useSignalIsAvailable('vtec_active');

  const mapKpa = useVehicleSignal('map_kpa');
  const coolantC = useVehicleSignal('coolant_temp_c');
  const fuelPct = useVehicleSignal('fuel_pct');
  const gearRaw = useVehicleSignal('gear');
  const vtecActive = useVehicleSignal('vtec_active');
  const vtecState = vtecIndicatorState(vtecActive, vtecLive);
  /* Lit colour only. Unlit stays COLORS.lampOff, the same dark slot
     every other telltale sits in when it is not lit. */
  const vtecLit = vtecLitColor(useSettingsSelector((s) => s.vtec_color));
  const lampStates = useLampStates();
  const odoMiles = useOdometer();
  const nav = useNavigation();

  /* Invented until there are real switches. Off unless the owner
     turns it on - see cluster/notifications.js for why that default
     is not negotiable. */
  const notice = useSimulatedNotifications();
  const media = useMedia();
  const handoff = useScreenHandoff();

  const gearSlotEls = useRef([]);
  const prevGear = useRef(gearRaw);
  const shiftFrame = useRef(null);

  /* Paint the strip at a fractional slot position.
   *
   * Fractional because mid-slam the strip sits between two gears, and
   * both neighbours have to be lit correctly for the travel to read.
   * Only slots within two of centre are touched; the rest were set to
   * nothing once and stay there. */
  /* Cached, the same way the crescent's cell colours are.
   *
   * Without this the strip wrote opacity, transform and fill to every
   * slot in range on every frame of every shift - about 150 attribute
   * writes a second with the simulator rowing through the gears, and
   * enough to cost real frames under throttle. opacity and transform
   * genuinely change each frame while it moves; fill does not, and
   * slots sitting at zero do not need telling twice. */
  const slotState = useRef([]);

  /* Read through a ref so paintStrip never has to be rebuilt when the
     gearbox setting changes - it is handed to a rAF loop, and a new
     identity mid-slam would cancel the shift animation in flight. */
  const slotCountRef = useRef(slots.length);
  slotCountRef.current = slots.length;

  const paintStrip = useCallback((pos, flash) => {
    /* 1.75 rather than 2.2: slotOpacity is already under 0.02 by
     * then, so the extra pair of slots was being painted to no
     * visible end. */
    const dx = -(pos - GEAR_NEUTRAL_SLOT) * GEAR_PITCH;

    for (let i = 0; i < slotCountRef.current; i += 1) {
      const el = gearSlotEls.current[i];
      if (!el) continue;
      const cache = slotState.current[i] || (slotState.current[i] = {});
      const d = Math.abs(i - pos);

      if (d >= 1.75) {
        if (cache.o !== '0') {
          el.setAttribute('opacity', '0');
          cache.o = '0';
        }
        continue;
      }

      const x = gearSlotX(i);
      const sc = slotScale(d);
      const o = slotOpacity(d).toFixed(3);
      const tr = `translate(${dx.toFixed(2)} 0) translate(${x} ${GEAR_CY}) `
        + `scale(${sc.toFixed(3)}) translate(${-x} ${-GEAR_CY})`;
      const fill = flash && d < 0.5 ? flash : COLORS.white;

      if (cache.o !== o) { el.setAttribute('opacity', o); cache.o = o; }
      if (cache.t !== tr) { el.setAttribute('transform', tr); cache.t = tr; }
      if (cache.f !== fill) { el.setAttribute('fill', fill); cache.f = fill; }
    }
  }, []);

  /* Runs only while a shift is settling, then stops.
   *
   * A permanent rAF loop for something that happens a few times a
   * minute would burn a callback every frame for nothing. The two that
   * already run are earning it - the crescent and the speedo move
   * continuously - and this one does not. */
  useEffect(() => {
    const from = prevGear.current;
    prevGear.current = gearRaw;

    const toIdx = slots.indexOf(gearRaw);
    const fromIdx = slots.indexOf(from);

    /* No signal, or a gear this strip has no slot for: park it on
     * neutral's position with everything ghosted and leave it. */
    if (!gearLive || toIdx < 0) {
      paintStrip(GEAR_NEUTRAL_SLOT, null);
      for (const el of gearSlotEls.current) {
        if (el) el.setAttribute('opacity', '0');
      }
      return undefined;
    }

    if (fromIdx < 0 || fromIdx === toIdx) {
      paintStrip(toIdx, null);
      return undefined;
    }

    /* White going up, red coming down - the one piece kept from the
     * old single-glyph version, because direction is worth knowing at
     * a glance and colour carries it without costing a pixel. */
    const flash = gearRaw > from ? COLORS.white : COLORS.red;
    const start = performance.now();

    if (shiftFrame.current !== null) cancelAnimationFrame(shiftFrame.current);

    const step = (now) => {
      const u = Math.min(1, (now - start) / SHIFT_MS);
      const pos = fromIdx + (toIdx - fromIdx) * easeSlam(u);
      paintStrip(pos, u < 1 ? flash : null);

      if (u < 1) {
        shiftFrame.current = requestAnimationFrame(step);
      } else {
        paintStrip(toIdx, null);
        shiftFrame.current = null;
      }
    };

    shiftFrame.current = requestAnimationFrame(step);
    return () => {
      if (shiftFrame.current !== null) {
        cancelAnimationFrame(shiftFrame.current);
        shiftFrame.current = null;
        /* Shifting again mid-slam must not leave the strip parked
         * between two gears. */
        paintStrip(toIdx, null);
      }
    };
  }, [gearRaw, gearLive, paintStrip, slots]);

  // Refs so the animation loop sees current values without being
  // rebuilt every time one of them ticks.
  const live = useRef({ rpmLive, speedLive, mapLive, mapKpa });
  live.current = { rpmLive, speedLive, mapLive, mapKpa };

  /* Static geometry. Built once and never rebuilt: identical element
   * references mean React skips this whole subtree on every later
   * render, so eighty paths cost nothing after the first paint. */
  const cellPaths = useMemo(
    () => Array.from({ length: CRESCENT.cells }, (_, i) => crescentCell(i)), [],
  );
  const numerals = useMemo(
    () => tachNumerals(maxRpm).map(({ n, frac }) => ({
      n,
      red: numeralIsRedline(n, redlineRpm, maxRpm),
      ...crescentNumeral(frac),
    })),
    [maxRpm, redlineRpm],
  );
  /* The row of lamps is fixed furniture; only its colours change.
     It used to be rebuilt whenever a shift point moved, because the
     geometry call also decided which lamps were lit. */
  const shiftGeom = useMemo(() => shiftSegments(0, {}), []);
  const railPath = useMemo(() => arcPath(
    CRESCENT.cx, CRESCENT.cy, CRESCENT.r - crescentThickness(0) / 2 - 5,
    -CRESCENT.span, CRESCENT.span,
  ), []);

  /* The last live rpm, so the sweep hands back to the car
     rather than to a value recomputed here. */
  const lastRpm = useRef(0);
  /* True while the startup sweep is driving the crescent. */
  const sweeping = useRef(false);
  const applyRpm = useCallback((rpm) => {
    lastRpm.current = rpm;
    /* WHILE THE SWEEP RUNS, IT OWNS THESE CELLS.
     
       Without this the two of them write the same 80 fills and the
       rpm wins, because it arrives continuously while the sweep
       steps every 50ms. Caught by screenshotting the crescent at the
       peak of its sweep: fifteen cells lit at idle rpm where
       seventy-seven were asked for. Exactly the race the needle had,
       one layout over. */
    if (sweeping.current) return;
    const { rpmLive: ok, mapLive: mapOk, mapKpa: map } = live.current;
    const lit = ok ? cellsLit(rpm, maxRpm) : 0;
    const redFrom = redlineFromCell(redlineRpm, maxRpm);

    for (let i = 0; i < CRESCENT.cells; i += 1) {
      const el = cellEls.current[i];
      if (!el) continue;
      let want;
      if (i < lit) want = i >= redFrom ? COLORS.redHot : cellColor(i / (CRESCENT.cells - 1));
      else want = i >= redFrom ? COLORS.redDim : 'none';
      if (cellColors.current[i] !== want) {
        el.setAttribute('fill', want);
        cellColors.current[i] = want;
      }
    }

    /* Colour by rpm, not by where a lamp sits in the row.
       The old version tiered lamps positionally - green for the outer
       three pairs, amber for the next two - so neither stage setting
       chose a colour. Stage one and stage two now mean what they say. */
    const tier = ok ? shiftTier(rpm, shift) : 'off';
    const fill = ok ? shiftFill(rpm, shift) : 0;
    /* Ceil, not round, so the first pair lights the moment you pass
       the start point. With round, a fill of 4% - which is what 66 rpm
       past a 1500 rpm span comes to - showed nothing at all, and the
       control's own label says the lamps light there. Caught by
       sampling the real bar against the real rpm, not by arithmetic. */
    const pairs = shiftGeom.length / 2;
    const litPairs = fill > 0 ? Math.max(1, Math.ceil(fill * pairs)) : 0;
    for (let i = 0; i < shiftGeom.length; i += 1) {
      const el = shiftEls.current[i];
      if (!el) continue;
      const pair = Math.min(i, shiftGeom.length - 1 - i);
      const isLit = tier !== 'off' && pair < litPairs;
      const want = shiftCellFill(isLit, tier, classicShiftLights, SHIFT_COLORS);
      if (shiftColors.current[i] !== want) {
        el.setAttribute('fill', want);
        shiftColors.current[i] = want;
      }
    }

    /* Flash the bar at the hard redline.
     *
     * The Default Layout has done this since it was written and Track
     * never did, so the one cluster that ships had no hard-cut
     * warning at all - the lamps simply stopped getting redder.
     *
     * Driven off the clock rather than an interval. useSmoothedSignal
     * calls this every frame by design, so the phase can just be read
     * from the time; the Default Layout's version runs setState inside
     * a 70ms setInterval, which re-renders its whole subtree fourteen
     * times a second to change one opacity. Same 70ms cadence, no
     * timer, no render.
     *
     * Group opacity, not per-cell fill, so it cannot fight the colour
     * writes above - and so an unlit lamp stays unlit while flashing
     * instead of being dimmed into looking lit. */
    const wantFlash = shiftFlashOpacity(
      performance.now(), ok && rpm >= redlineRpm,
    );
    if (shiftFlash.current !== wantFlash) {
      shiftFlash.current = wantFlash;
      if (shiftGroupEl.current) {
        shiftGroupEl.current.setAttribute('opacity', String(wantFlash));
      }
    }

    if (railEl.current) {
      // Both halves have to be real. The rail says 'you are using
      // little fuel', which is a claim about load - rpm x MAP - so a
      // stale MAP would turn it green on no evidence.
      //
      // Fades rather than snaps. It used to be a boolean, so the rail
      // flicked between two colours as load wandered across 150000 and
      // said nothing about how close you were to crossing it.
      //
      // Quantised to 32 steps before mixing: load is noisy, and
      // without this the attribute would be rewritten on almost every
      // frame for a colour change no one can see. It also keeps the
      // 'only write when it changed' guard below meaningful.
      const mix = ok && mapOk ? economyMix(rpm, map) : 0;
      const stepped = Math.round(mix * 32) / 32;
      const want = mixHex(COLORS.rim, COLORS.green, stepped);
      if (railEl.current.getAttribute('stroke') !== want) {
        railEl.current.setAttribute('stroke', want);
      }
    }
    // Depends on the shift points now, so changing them in settings
    // takes effect without a reload. An empty array here would have
    // frozen whatever values were in force when the cluster mounted.
  }, [maxRpm, redlineRpm, shift, shiftGeom, classicShiftLights]);

  const applySpeed = useCallback((mph) => {
    const el = speedEl.current;
    if (!el) return;
    // formatValue returns null for a missing reading, which is not the
    // same as a zero - but speedLive has already decided that, so a
    // null here would mean a live signal that is not a number.
    const shown = formatValue('speed', mph, speedUnit);
    const text = live.current.speedLive && shown !== null ? shown : DASH;
    if (el.textContent !== text) el.textContent = text;
  }, [speedUnit]);

  useSmoothedSignal('rpm', applyRpm, { tau: 0.07, epsilon: 2 });

  /* THE CRESCENT SWEEPS TOO.
   
     #245 and #251 both shipped under the title of giving Track its
     sweep, and both only ever touched EdgeGauges - the fuel and
     coolant bars down the sides. The crescent, which is the
     instrument anyone means by "the gauge" on this layout, was never
     wired to the self-test at all. The owner reported it three
     times; I fixed the wrong thing twice and then went looking for a
     performance fault that was not there.
   
     The cells are already driven imperatively by applyRpm, so this
     is the same mechanism with a swept fraction standing in for the
     reading. When the sweep ends it hands straight back to the live
     rpm rather than to a computed value, so the crescent cannot
     stick wherever the sweep left it. */
  /* Where the sweep currently has the crescent, so the settle knows
     what it is travelling FROM. */
  const sweptFrac = useRef(0);
  const settleTimer = useRef(null);

  /* One place that turns a fraction into 80 cell fills, used by the
     sweep and by the settle that follows it. */
  /* The shift lights RUN THROUGH THE REV RANGE during the check.
   
     The first version lit them all at once like a telltale, which
     was what had been asked for and not what was meant: "I didn't
     mean the shift lights to be a bulb check... I was thinking more
     of like how the gauge sweeps work, where it runs through the
     sweep range of the revs."
   
     The better idea, and not only cosmetically. All-on proves the
     lamps light; running through proves the THRESHOLDS do - that
     stage one arrives where the setting says and the bar fills in
     the right order. So the sweep's fraction becomes a synthetic rpm
     and goes through shiftTier and shiftFill, the same functions the
     live path uses. What you watch at key-on is what you would see
     winding the engine out. */
  const paintShiftLamps = useCallback((frac) => {
    const atRpm = frac === null ? null : frac * redlineRpm;
    const tier = atRpm === null ? 'off' : shiftTier(atRpm, shift);
    const fill = atRpm === null ? 0 : shiftFill(atRpm, shift);
    const pairs = shiftGeom.length / 2;
    const litPairs = fill > 0 ? Math.max(1, Math.ceil(fill * pairs)) : 0;
    for (let i = 0; i < shiftGeom.length; i += 1) {
      const el = shiftEls.current[i];
      if (!el) continue;
      const pair = Math.min(i, shiftGeom.length - 1 - i);
      const isLit = tier !== 'off' && pair < litPairs;
      const want = shiftCellFill(isLit, tier, classicShiftLights, SHIFT_COLORS);
      if (shiftColors.current[i] !== want) {
        el.setAttribute('fill', want);
        shiftColors.current[i] = want;
      }
    }
  }, [shiftGeom, classicShiftLights, redlineRpm, shift]);

  const paintCells = useCallback((frac) => {
    const lit = Math.round(Math.max(0, Math.min(1, frac)) * CRESCENT.cells);
    const redFrom = redlineFromCell(redlineRpm, maxRpm);
    for (let i = 0; i < CRESCENT.cells; i += 1) {
      const el = cellEls.current[i];
      if (!el) continue;
      let want;
      if (i < lit) want = i >= redFrom ? COLORS.redHot : cellColor(i / (CRESCENT.cells - 1));
      else want = i >= redFrom ? COLORS.redDim : 'none';
      if (cellColors.current[i] !== want) {
        el.setAttribute('fill', want);
        cellColors.current[i] = want;
      }
    }
  }, [redlineRpm, maxRpm]);

  const paintCrescent = useCallback((frac) => {
    if (frac === null) {
      /* TRAVEL TO THE LIVE READING, don't cut to it.
       
         This used to release and call applyRpm in the same tick,
         which jumps the crescent from wherever the sweep ended -
         zero, all cells out - straight to the idle reading. The
         owner, watching Track after the crescent finally swept:
         "just like the default layout on how it was doing the
         snapback, the current track setup is doing the same thing."
       
         It is the same fault the needle had in #236 and the same
         answer: go to the value rather than letting go of it. The
         needle could use a CSS transition because it rotates; 80
         discrete cell fills cannot, so the fraction is stepped
         there over the same SELF_TEST_SETTLE_MS. */
      const from = sweptFrac.current;
      const to = CRESCENT.cells > 0
        ? cellsLit(lastRpm.current, maxRpm) / CRESCENT.cells
        : 0;
      const t0 = Date.now();
      if (settleTimer.current) clearInterval(settleTimer.current);
      settleTimer.current = setInterval(() => {
        const p = Math.min((Date.now() - t0) / SELF_TEST_SETTLE_MS, 1);
        /* Ease out, so it arrives rather than stopping dead. */
        const eased = 1 - Math.pow(1 - p, 3);
        paintCells(from + (to - from) * eased);
        if (p >= 1) {
          clearInterval(settleTimer.current);
          settleTimer.current = null;
          /* Only now does the rpm signal get its cells back. */
          sweeping.current = false;
          paintShiftLamps(null);
          applyRpm(lastRpm.current);
        }
      }, SELF_TEST_SWEEP_STEP_MS);
      return;
    }
    sweeping.current = true;
    sweptFrac.current = frac;
    paintShiftLamps(frac);
    paintCells(frac);
  }, [applyRpm, paintCells, paintShiftLamps, maxRpm]);

  /* Pulled out so the dependency is the function itself, not a
     property read off an object the linter cannot see into. It is
     stable - useCallback with no deps - so this subscribes once. */
  /* A settle left running after unmount would write to detached
     nodes, and a second self-test would race it. */
  useEffect(() => () => {
    if (settleTimer.current) clearInterval(settleTimer.current);
  }, []);

  const { subscribeSweep } = selfTest;
  useEffect(() => subscribeSweep((frac) => paintCrescent(frac)),
    [subscribeSweep, paintCrescent]);
  useSmoothedSignal('speed_mph', applySpeed, { tau: 0.18, epsilon: 0.4 });

  // The coolant needle's position used to be worked out here, from a
  // 40-120 range written in this file alone. EdgeGauges derives it
  // from the temperature now, through coolantGaugeFrac, so the needle
  // and the marker colour cannot end up reading two different scales.

  const tempUnit = useUnit('temperature');

  /* Which readouts, how many, and where - three separate decisions
   * now, and none of them taken here. The grid used to be a literal
   * array of six: the channels, the count and the two-column layout
   * were one thing written once, so changing any of them meant
   * editing the cluster.
   *
   * Selected as a string rather than the array itself. A selector
   * that returns a fresh array makes useSyncExternalStore see a
   * changed value on every render and re-render for ever; joining to
   * a primitive cannot. */
  const slotsCsv = useSettingsSelector(
    (s) => (Array.isArray(s.readout_slots) ? s.readout_slots.join(',') : '')
  );
  const slotCount = useSettingsSelector((s) => s.readout_count);
  const readoutIds = useMemo(
    () => readoutSlots(slotsCsv ? slotsCsv.split(',') : [], slotCount),
    [slotsCsv, slotCount]
  );
  const grid = useReadoutItems(readoutIds);
  const gridPositions = useMemo(() => readoutPositions(grid.length), [grid.length]);

  return (
   <SelfTestContext.Provider value={selfTest.active}>
    <SelfTestSweepContext.Provider value={selfTest.subscribeSweep}>
    <svg
      viewBox="0 0 1920 720"
      width="100%"
      height="100%"
      style={{ display: 'block', background: COLORS.bg }}
      data-testid="cluster-hybrid"
    >
      <Defs />

      {/* Everything before the lamp band, dimmed. */}
      <g style={dim}>

      <clipPath id="cl-underarch">
        <path d={`M 240 60 L 240 ${SWOOP_Y} ${SWOOP.slice(2)} L 1680 ${SWOOP_Y} L 1680 60 Z`} />
      </clipPath>
      <g clipPath="url(#cl-underarch)">
        <ellipse cx="960" cy="392" rx="590" ry="286" fill="url(#cl-bloom)" />
        {/* The breathing core. Small on purpose - see the note in
            index.css; breathing the full bloom cost 6fps and 44 extra
            dropped frames under throttle, and nobody can see the outer
            third of a glow move anyway. */}
        <ellipse className="cluster-bloom" cx="960" cy="392" rx="300" ry="150" fill="url(#cl-bloom)" />
      </g>

      {/* Drawn once, referenced twice: the reflection is a <use> of the
          live crescent, so it can never drift out of step with it. */}
      <g id="cl-crescent">
        {cellPaths.map((d, i) => (
          <path key={i} ref={(el) => { cellEls.current[i] = el; }} d={d} fill="none"
            data-crescent-cell={i} />
        ))}
        <path
          ref={railEl}
          data-testid="eco-rail"
          d={railPath}
          fill="none"
          stroke={COLORS.rim}
          strokeWidth="3"
          opacity="0.95"
        />
        {numerals.map(({ n, x, y, red }) => (
          <text key={n} x={x} y={y + 10} fontFamily={FONT_NUM} fontSize="30" fontWeight="900"
            textAnchor="middle" fill={red ? COLORS.red : COLORS.white}>{n}</text>
        ))}
      </g>
      <g mask="url(#cl-mirrormask)" opacity="0.34">
        <use href="#cl-crescent" transform="translate(0,684) scale(1,-1)" />
      </g>

      <text x="960" y="146" fontFamily={FONT_UI} fontSize="16" letterSpacing="1"
        textAnchor="middle" fill={COLORS.label}>x1000 r/min</text>

      <path d={SWOOP} fill="none" stroke="url(#cl-swoop)" strokeWidth="5" />

      <text ref={speedEl} x="960" y="408" fontFamily={FONT_NUM} fontSize="116" fontWeight="900"
        textAnchor="middle" fill={COLORS.white}>{speedLive ? '0' : DASH}</text>
      <text x="960" y="446" fontFamily={FONT_UI} fontSize="33" fontWeight="500" letterSpacing="2"
        textAnchor="middle" fill={COLORS.white}>{unitLabel('speed', speedUnit).toLowerCase()}</text>

      {/* The gear strip. Every slot is drawn once and never
          re-rendered; the slam moves and fades them by attribute, the
          same way the crescent's cells are driven. */}
      <g data-testid="gear-strip">
        {slots.map((g, i) => (
          <text
            key={g}
            ref={(el) => { gearSlotEls.current[i] = el; }}
            x={gearSlotX(i)}
            y="322"
            fontFamily={FONT_NUM}
            fontSize="108"
            fontWeight="900"
            textAnchor="middle"
            fill={COLORS.white}
            opacity="0"
          >
            {gearSlotLabel(g)}
          </text>
        ))}
      </g>
      <text x="1688" y="268" fontFamily={FONT_UI} fontSize="22" fontWeight="500" letterSpacing="2"
        fill={COLORS.red}>{mode}</text>

      {/* VTEC, mirroring the mode badge across the centre line.

          Here rather than in the lamp band for two reasons. The band
          has eight fixed slots and all eight are faults - a lamp there
          is read as "something is wrong", and an engaged cam is not
          wrong. And the band is the one region held outside the
          brightness dim, which is a safety measure for telltales that
          VTEC has no claim on.

          Lit colour is the owner's choice, green or red, resolved
          from a name rather than a stored hex. Green is the default
          because SEVERITY.active is this project's colour for "a
          system you chose is running". Red is offered because this is
          a cam change on a Honda and that is a matter of taste, not
          of safety - it carries no warning meaning here, and the
          eight slots that do are in the band above.

          Unlit is not configurable and matches every other telltale.

          Drawn only when the ECU is actually reporting: see
          vtecIndicatorState. */}
      {vtecState !== 'hidden' && (
        <text x="232" y="268" fontFamily={FONT_UI} fontSize="22" fontWeight="500" letterSpacing="2"
          textAnchor="middle" data-testid="vtec-indicator"
          fill={vtecState === 'on' ? vtecLit : COLORS.lampOff}>VTEC</text>
      )}

      <g ref={shiftGroupEl} data-testid="shift-bar">
        {shiftGeom.map((s, i) => (
          <rect key={i} ref={(el) => { shiftEls.current[i] = el; }}
            x={s.x} y={SHIFT.y} width={s.w} height="11" rx="3" fill="#1a1a20" />
        ))}
      </g>

      {/* 34, not 28: at 56px a lamp is 42px tall, and centred on 28
          its top edge sat 7px from the panel edge where a bezel can
          eat it. Nothing else lives here until the edge gauges at
          y=196. */}
      </g>

      {/* OUTSIDE the dimmed groups, deliberately. A warning lamp that
          fades with the rest of the cluster is the one element that
          must not: it is the part of the display whose whole job is to
          be noticed. Factory clusters wire the telltales separately
          from the backlighting for the same reason.

          It sits between the two groups rather than being moved to the
          end, so paint order is exactly what it was - the cog and the
          Android Auto button still draw over it. */}
      <LampBand y={34} states={lampStates} />
      <g style={dim}>
      <SettingsCog y={34} onOpen={onOpenSettings} />
      <AndroidAutoButton
        y={34}
        visible={handoff.state === 'background'}
        onOpen={takeScreen}
      />

      <EdgeGauges
        coolantC={coolantC}
        coolantAvailable={coolantLive}
        fuelFrac={fuelPct}
        fuelAvailable={fuelLive}
        fillerSide="left"
      />

      <LowerZone>
        {/* Everything the notice covers, in one group that fades.
          *
          * The scrim alone could not do this. Measured against a
          * live notice, it is already 85% black over the readout
          * chips - and 15% of a near-white glyph on a black panel is
          * still perfectly readable, so ECT, TPS, OIL P and MAP sat
          * right through "REAR RIGHT DOOR OPEN" and the SIMULATED
          * tag was lost among them. Pushing the scrim to fully
          * opaque would stop being a scrim and start being a box
          * dropped on the dash; the soft edge is what makes it look
          * like part of the cluster.
          *
          * So the band's own content steps back instead. That is
          * also closer to what was asked for - "kind of blur it out,
          * show the notification, and then when it goes away it
          * returns back to the way it was" - except done with
          * opacity, since this project draws no blur anywhere.
          *
          * It does hide live readings behind a notice, which is
          * worth being plain about. Two things make that the right
          * trade: it only happens when the demo is deliberately
          * switched on, since these notices are invented and off by
          * default; and a real car does exactly this - a door-open
          * warning takes the display and gives it straight back. */}
        <g
          style={{
            opacity: notice ? NOTICE_DIM : 1,
            transition: `opacity ${NOTICE_FADE_MS}ms ease`,
          }}
          data-testid="lower-zone-content"
        >
        {/* Navigation takes this slot while it has something to
            say, and gives it straight back when it does not. Both
            are "what is my phone doing", and a turn beats a track -
            which is also what every factory cluster does with the
            same square of glass. */}
        {nav && nav.guidance
          ? <NavGuidance cx={452} cy={532} nav={nav} />
          : <MediaSlot cx={452} cy={532} track={media.track} />}
        <text x="452" y="634" fontFamily={FONT_NUM} fontSize="19" textAnchor="middle"
          fill={COLORS.value}>{clock}</text>
        <DataGrid items={grid} positions={gridPositions} />
        {/* Whole miles, like a factory odometer, and shown even when
            every gauge around it has dashed out - the mileage is
            history, not a reading. */}
        <TripBlock
          cx={1480}
          cy={548}
          odo={Number.isFinite(odoMiles)
            ? `${Math.floor(convert('distance', odoMiles, distanceUnit)).toLocaleString()} ${distanceUnit}`
            : null}
        />

        </g>

        {/* Last in the zone, so it draws over the media slot, the
            clock, the readouts and the trip block - all of which it
            is deliberately covering. The band returns exactly as it
            was when the notice clears, which is what was asked for.
            Outside the fading group, so the notice itself stays at
            full strength. */}
        <NotificationSlot note={notice} />
      </LowerZone>
      </g>
    </svg>
    </SelfTestSweepContext.Provider>
   </SelfTestContext.Provider>
  );
};

export default Hybrid;
