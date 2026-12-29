import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';

const SettingsContext = createContext(null);

const SETTINGS_STORAGE_KEY = 'fran.dashboard.settings.v2';

/**
 * Every setting the dash actually has.
 *
 * Anything not listed here is dropped on load and on save. That
 * matters: sanitizeSettings used to spread ...incoming wholesale, so
 * any key ever written to localStorage survived forever and removing
 * a setting from this file would not remove it from a Pi that had
 * already saved it.
 *
 * Removed in the settings cleanup, all of them written by a control
 * and read by nothing:
 *   layout / DEFAULT_LAYOUT   - a second layout system. Dashboard uses
 *                               useLayoutStore with different widget
 *                               ids; this one was never rendered, and
 *                               it held the stale 170 and 180 speedo
 *                               maxima that disagreed with the real
 *                               gauges at 160.
 *   layout_preset             - Dash Builder tab
 *   widget_visibility         - Dash Builder tab
 *   gauge_scale               - Dash Builder tab, gauge size is 420px
 *                               hardcoded in Dashboard
 *   warn_coolant / warn_oil   - checkboxes nothing consulted
 *   featureToggles            - never read
 *   gauge_style               - never read
 *   custom_gauges             - never read
 *   aa_mode                   - never read
 *   data_source               - moved to SIGNAL_SOURCE in backend/.env
 *                               in phase 2; which source runs is a
 *                               deployment property, not a preference
 *
 * auto_dim is kept deliberately. Nothing acts on it yet, but it is a
 * placeholder for functionality that is wanted rather than a leftover,
 * and its control says so on screen.
 *
 * wifi_enabled and bluetooth_enabled used to be kept on the same
 * grounds and are now gone. The functionality arrived, and it does not
 * use them: the connectivity rows read the real radios through the
 * backend. A placeholder for something that has since been built
 * another way is a leftover, whatever the comment beside it says.
 */
export const DEFAULT_SETTINGS = {
  version: 2,

  // which cluster is drawn
  //
  // Stored rather than read from the URL, so the Pi boots into the
  // chosen instrument. It was ?cluster= only, which meant the kiosk
  // needed an environment override in its systemd unit to show
  // anything but the default - a unit edit, on a car computer, to
  // change which gauges you look at.
  //
  // An unknown id here resolves to the default rather than failing;
  // see cluster/registry.js.
  cluster_id: 'hybrid',

  // appearance
  brightness: 100,
  // Chrome around each MIL tell-tale. Off by default: the border and
  // fill were drawn whether or not a lamp was lit, so the bottom row
  // read as seven empty boxes.
  // Which colour VTEC lights in when the cam changes. A name, not a
  // hex - see VTEC_COLORS in cluster/theme.js. Unlit is untouched by
  // this and stays the same dark slot as every other telltale.
  vtec_color: 'green',
  mil_borders: false,

  // The middle readout grid: how many, and which channels in which
  // order. Three columns by three rows is the ceiling, and it is set
  // by text width rather than taste - see readouts.js. The defaults
  // are the six that were hardcoded into the cluster before the grid
  // became something the driver could choose.
  readout_count: 6,
  readout_slots: ['ect', 'iat', 'oilt', 'tps', 'oilp', 'map'],

  // display canvas
  //
  // The cluster is laid out against this size and scaled to fit the
  // real screen (see useCanvasScale). It defaults to the panel going
  // in the car rather than to whatever monitor is on the bench, so
  // what you see while working is framed the way the car will frame
  // it. On a taller screen the leftover shows as letterbox bars.
  canvas_width: 1920,
  canvas_height: 720,

  // which tell-tales are drawn when nothing is wrong
  //
  // false hides a lamp from the normal cluster. It does NOT silence
  // it: WarningPanel draws any lamp that is actually firing whatever
  // this says, so hiding keeps a clean cluster when all is well and
  // still tells you when it is not.
  //
  // OIL PRESSURE, TEMP HIGH and BRAKE are absent on purpose. They are
  // in PERMANENT_LAMPS and cannot be hidden at all - a value here
  // would imply otherwise.
  lamp_visibility: {
    check_engine: true,
    low_fuel: true,
    maintenance: true,
    abs_warning: true,
  },

  // units and behaviour
  //
  // Per quantity, not one imperial/metric switch. The old single key
  // was written by a control and read by nothing, while three display
  // sites each decided for themselves - the cluster converted to
  // Fahrenheit, the Dashboard's coolant gauge showed raw Celsius, and
  // Live Diagnostics labelled Fahrenheit. Same signal, different
  // units, depending on which screen you looked at.
  //
  // Per quantity is also what was asked for: mph with Fahrenheit and
  // bar is a reasonable combination and one toggle cannot express it.
  //
  // These MUST be listed here. Anything absent from DEFAULT_SETTINGS
  // is dropped on load and on save, so a units key missing from this
  // whitelist would appear to work and then forget itself on the next
  // boot.
  units_temperature: 'F',
  units_pressure: 'psi',
  units_speed: 'mph',

  /* 12 or 24 hour, for the one clock the cluster draws.
   *
   * Sits with the units because it is the same kind of thing - how a
   * number is written, not what is measured - and that is where the
   * owner put it: "maybe that would go under time. In the general
   * settings." It is read in App.js, above both clusters, so there is
   * no asymmetry to declare; one formatted string goes to whichever
   * cluster is up. */
  clock_24h: false,

  // Legacy. Kept only so a Pi that already saved 'metric' migrates to
  // the three keys above rather than silently reverting to imperial -
  // see resolveUnit in lib/units.js. Remove once the cars in service
  // have all booted the new build at least once.
  units: 'imperial',

  // audio
  //
  // chime_volume stays and its control stays, greyed, saying there is
  // no audio output yet. warning_sounds went with it: it was a second
  // switch for the same absent sound, and two controls for one missing
  // thing is worse than one.
  chime_volume: 70,

  // ── The tachometer, in three independent parts ──
  //
  // These replace yellow_shift, red_shift and redline, which were
  // three numbers doing four jobs between them. The full account is
  // in cluster/tachScale.js; the short version is that `redline` was
  // both the crescent's red band AND the shift bar's top, the dial's
  // own scale was a hardcoded 8000 so any redline at or above that
  // drew identically, `yellow_shift` set where the bar STARTED rather
  // than where anything turned yellow, and `red_shift` was never read
  // by the cluster in the car at all.
  //
  // No migration from the old keys. They are a tangle, and carrying a
  // tangle forward through a mapping just hides it - the whitelist
  // drops them on the next load and these defaults take over.

  // 1. How far the dial counts. Numerals are drawn every 1000.
  tach_max_rpm: 8000,

  // 2. Where the red band begins. It runs from here to the top of the
  //    scale above, so it cannot be "past the end" any more.
  redline_start: 7000,

  // 3. The shift lamps, which deliberately do NOT read the redline.
  //    You often shift before it; tying them together was the bug.
  shift_start: 5500,
  shift_stage1: 6500,
  shift_stage2: 7000,

  // 'classic'    - the original orange-red bar
  // 'sequential' - green through amber into red across the seven lamps
  shift_light_style: 'classic',

  // Invented door, hood, trunk and belt notifications, for looking at
  // the slot before there is anything real to put in it.
  //
  // OFF, and this default is not a matter of taste. Nothing in KPro's
  // broadcast carries a door, hood, trunk or belt state, so every one
  // of these is fabricated - and a driver who sees DOOR AJAR pulls
  // over and checks their doors. See cluster/notifications.js.
  demo_notifications: false,

  // How many forward gears the transmission has.
  //
  // Asked for directly - "some people might do six, some people might
  // do five" - and auto-detection was considered and rejected: a
  // gearbox is a fact about the car the owner knows and the dash does
  // not, and a detector would be guessing from the rpm/speed ratio,
  // which is the data already in question here. See
  // cluster/gearStack.js for what this can and cannot catch.
  //
  // Six because that is what both clusters already assumed.
  gear_count: 6,

  // How far the speedometer dial counts, in mph.
  //
  // Canonical, like everything else stored here, because the ECU
  // broadcasts speed_mph. Storing it in display units would mean the
  // dial rescaling itself when someone switched to km/h: the setting
  // would read 160 and mean 160km/h, which is 99mph.
  //
  // The factory dial stopped at 130 behind a 98hp A20. There is a
  // K24A2 in the car now, and a dial that stops short of what the car
  // can do reads as a governor. 160 is also what the TSX used, which
  // is the factory cluster for this engine. See cluster/speedoScale.js
  // for how a stored figure becomes numerals.
  speedo_max: 160,

  // Which info gauges are drawn at all. This is your choice and is
  // separate from whether the signal exists: a gauge switched off here
  // is gone, while one left on with nothing behind it renders dimmed
  // with dashes until data arrives.
  //
  // Not to be confused with the widget_visibility key removed in the
  // settings cleanup. That one was written by the Dash Builder tab and
  // read by nothing. These are read by InfoGauges.
  gauge_visibility: {
    fuel: true,
    coolant: true,
    battery: true,
    oil_pressure: true,
  },

  // placeholder, not yet acted on
  auto_dim: false,
};

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

export const sanitizeSettings = (incoming = {}) => {
  /* Deep enough to break the link to DEFAULT_SETTINGS.
   *
   * This was a shallow spread, so any key the caller did not override
   * came back as the SAME array or object the defaults hold. Whoever
   * received it could mutate the application's defaults for the rest
   * of the session, from anywhere, with a push or an assignment that
   * looked entirely local. gauge_visibility had carried that since it
   * was added; readout_slots would have joined it.
   *
   * Only one level is needed: no default nests deeper than a flat
   * list or a flat map. */
  const next = {};
  for (const key of SETTING_KEYS) {
    const base = DEFAULT_SETTINGS[key];
    if (Array.isArray(base)) next[key] = [...base];
    else if (base && typeof base === 'object') next[key] = { ...base };
    else next[key] = base;
  }

  for (const key of SETTING_KEYS) {
    if (incoming[key] === undefined) continue;

    const fallback = DEFAULT_SETTINGS[key];
    const value = incoming[key];

    if (typeof fallback === 'number') {
      next[key] = Number.isFinite(Number(value)) ? Number(value) : fallback;
    } else if (typeof fallback === 'boolean') {
      next[key] = typeof value === 'boolean' ? value : fallback;
    } else if (typeof fallback === 'string') {
      next[key] = typeof value === 'string' ? value : fallback;
    } else if (Array.isArray(fallback)) {
      /* An ordered list of ids - readout_slots is the only one.
       *
       * This branch did not exist, and its absence was silent in the
       * worst way. Every other branch is keyed off the type of the
       * default, and the object branch below deliberately excludes
       * arrays, so an array setting matched nothing at all and kept
       * the default. The setting could be written, and came back the
       * same every time: the readout grid would have reverted on
       * every load with nothing to show why.
       *
       * Non-strings are dropped rather than failing the whole list,
       * so one bad entry in storage costs that entry and not the
       * user's whole arrangement. Which ids are meaningful is not
       * decided here - readoutSlots() drops ones the catalogue does
       * not know, which keeps cluster knowledge out of the settings
       * layer. */
      next[key] = Array.isArray(value)
        ? value.filter((v) => typeof v === 'string')
        : [...fallback];
    } else if (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
      // A flat map of booleans, gauge_visibility being the only one.
      // Same whitelist rule as the top level, one level down: unknown
      // sub-keys are dropped and wrong types fall back, so a gauge
      // renamed or removed later cannot linger in localStorage.
      const merged = { ...fallback };
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const subKey of Object.keys(fallback)) {
          if (typeof value[subKey] === 'boolean') merged[subKey] = value[subKey];
        }
      }
      next[key] = merged;
    }
  }

  return next;
};

/**
 * Turn the old single imperial/metric key into the three per-quantity
 * keys, once, on load.
 *
 * This has to happen BEFORE sanitizeSettings, and that ordering is the
 * whole point. Now that units_temperature and friends are in
 * DEFAULT_SETTINGS, sanitize fills them in with 'F' whenever they are
 * absent - so by the time anything downstream looks, the key is
 * present and a "fall back to the legacy setting" test can never fire.
 * A Pi that had saved 'metric' would read as Fahrenheit and look like
 * it had forgotten the setting.
 *
 * Only fills keys the saved settings do not already have, so a person
 * who has since chosen per-quantity units keeps their choice.
 */
export const migrateLegacyUnits = (incoming) => {
  if (!incoming || typeof incoming !== 'object') return incoming;
  const legacy = incoming.units;
  if (legacy !== 'metric' && legacy !== 'imperial') return incoming;

  const mapped = legacy === 'metric'
    ? { units_temperature: 'C', units_pressure: 'bar', units_speed: 'kph' }
    : { units_temperature: 'F', units_pressure: 'psi', units_speed: 'mph' };

  const next = { ...incoming };
  for (const [key, value] of Object.entries(mapped)) {
    if (next[key] === undefined) next[key] = value;
  }
  return next;
};

const loadInitialSettings = () => {
  try {
    const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!saved) return DEFAULT_SETTINGS;
    return sanitizeSettings(migrateLegacyUnits(JSON.parse(saved)));
  } catch (error) {
    console.warn('Unable to load saved dashboard settings, using defaults.', error);
    return DEFAULT_SETTINGS;
  }
};

const createSettingsStore = (initialState) => {
  let state = initialState;
  const listeners = new Set();

  return {
    getState: () => state,
    setState: (updater) => {
      const next = typeof updater === 'function' ? updater(state) : updater;
      state = sanitizeSettings(next);
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export const SettingsProvider = ({ children }) => {
  const storeRef = useRef(null);

  if (!storeRef.current) {
    storeRef.current = createSettingsStore(loadInitialSettings());
  }

  const store = storeRef.current;

  const subscribe = useCallback((listener) => store.subscribe(listener), [store]);
  const getSnapshot = useCallback(() => store.getState(), [store]);
  const settings = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage full or unavailable
    }
  }, [settings]);

  const updateSettings = useCallback(
    async (updates) => {
      store.setState((current) => ({ ...current, ...updates }));
      return true;
    },
    [store],
  );

  const updateSetting = useCallback((key, value) => updateSettings({ [key]: value }), [updateSettings]);

  const value = useMemo(
    () => ({
      isLoading: false,
      isSaving: false,
      updateSettings,
      updateSetting,
      reloadSettings: () => {},
      getSettingsSnapshot: store.getState,
      subscribeToSettings: store.subscribe,
    }),
    [store, updateSetting, updateSettings],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }

  const settings = useSyncExternalStore(
    context.subscribeToSettings,
    context.getSettingsSnapshot,
    context.getSettingsSnapshot,
  );

  return {
    settings,
    isLoading: context.isLoading,
    isSaving: context.isSaving,
    updateSettings: context.updateSettings,
    updateSetting: context.updateSetting,
    reloadSettings: context.reloadSettings,
  };
};

/**
 * Subscribe to one derived setting.
 *
 * The selector MUST return a primitive. Returning a fresh object or
 * array on each call makes useSyncExternalStore see a changed
 * snapshot every time it checks, and React will re-render forever.
 */
export const useSettingsSelector = (selector) => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettingsSelector must be used within a SettingsProvider');
  }

  return useSyncExternalStore(
    context.subscribeToSettings,
    () => selector(context.getSettingsSnapshot()),
    () => selector(context.getSettingsSnapshot()),
  );
};
