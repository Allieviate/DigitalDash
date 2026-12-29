import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import axios from 'axios';
// Backend URL resolution lives in src/apiUrl.js - see the note there on
// why this must not be re-derived per file.
import { API_URL } from '../apiUrl';

const VehicleDataContext = createContext(null);



const DEFAULT_SIGNALS = {
  rpm: 0,
  speed_mph: 0,
  gear: 0,
  fuel_pct: 1,
  coolant_temp_c: 25,
  oil_pressure_psi: 40,
  battery_voltage: 12.6,
  intake_air_temp_c: 25,
  throttle_pct: 0,
  map_kpa: 30,
  boost_psi: 0,
  vtec_active: false,
  ac_on: false,
  turn_left: false,
  turn_right: false,
  check_engine: false,
  maintenance: false,
  oil_pressure_warning: false,
  low_fuel: false,
  high_coolant: false,
  abs_warning: false,
  airbag_warning: false,
  brake_warning: false,
  headlights: false,
  high_beams: false,
};

// Fallback polling rate.
//
// This was 250ms on the assumption the socket would almost always be
// up and polling would be a rare stopgap. When the socket could not
// connect, that assumption made the fallback the only path and the
// needles moved four times a second - visibly choppy.
//
// Back to the 60Hz the dash was built around. It is more requests than
// the websocket needs, but a fallback that looks broken is not a
// fallback.
const FALLBACK_POLL_MS = 1000 / 60;

const SOURCE_STATUS_POLL_MS = 2000;

const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 10000;

// If the socket never opens - because nothing is proxying websockets
// at the served origin, for instance - stop retrying aggressively and
// settle on polling. Retrying twice a second forever is what made the
// dash feel glitchy.
const MAX_EAGER_ATTEMPTS = 5;
const IDLE_RETRY_MS = 60000;

// Data is considered live if something arrived recently, regardless of
// which transport delivered it.
const LIVE_WINDOW_MS = 2000;
const LIVENESS_TICK_MS = 500;

/* What the poll stores when the backend will not answer.
 *
 * A sentinel rather than null, so the three states stay three. It
 * carries no `source`, which means every consumer that asks "what is
 * feeding the dash" already treats it correctly - ecuLinkState reads
 * a sourceless status as a fault and lights the lamp, which is what
 * an unreachable backend is.
 */
export const SOURCE_UNREACHABLE = Object.freeze({ unreachable: true });

/* How many polls in a row have to fail first.
 *
 * At SOURCE_STATUS_POLL_MS this is about six seconds. One missed
 * poll is a blip and blanking on it would make the cluster flicker
 * on every hiccup - the reason UNKNOWN counts as available in the
 * first place. Three in a row is not a blip.
 *
 * The six seconds are not free: until the limit is reached the
 * gauges still show their last values as though measured. That is
 * the lesser of the two, and it is bounded, which the old behaviour
 * was not - it lasted until someone looked at the screen and
 * wondered why the car had been idling at 2,400 rpm for a minute.
 */
export const SOURCE_FAIL_LIMIT = 3;

export const AVAILABILITY = {
  LIVE: 'live',
  SIMULATED: 'simulated',
  UNAVAILABLE: 'unavailable',
  UNKNOWN: 'unknown',
};

/**
 * Which availability a signal has, given a /api/source-status payload.
 *
 * Pure, and exported so it can be tested without standing up the
 * provider, a websocket and an HTTP poll. It was a closure before, it
 * had no tests, and it shipped a bug that blanked the entire dash.
 *
 * @param {object|null} sourceStatus  the raw payload
 * @param {Set<string>|null} liveFields  source.live_fields, as a Set
 * @param {string} signalKey  the signal being asked about
 */
export const availabilityOf = (sourceStatus, liveFields, signalKey) => {
  /* The backend is not answering, which is not the same as not
   * having asked yet.
   *
   * Both used to be null. Null fell through to UNKNOWN below, and
   * UNKNOWN counts as available - for a good reason, that a single
   * missed poll should not blank the cluster. The cost was that the
   * backend dying looked exactly like the first two seconds after
   * boot: every gauge kept its last reading, at full brightness,
   * with nothing to say those numbers had stopped being measured.
   * Needle still on 2,400 rpm with nothing behind it.
   *
   * That is the honesty rule's central case, and the dash had it
   * backwards in the one situation where a driver cannot tell by
   * looking. Three states, not two: never asked, asked and
   * answered, asked and nothing came back. */
  if (sourceStatus?.unreachable) return AVAILABILITY.UNAVAILABLE;
  if (!sourceStatus?.source) return AVAILABILITY.UNKNOWN;

  const source = sourceStatus.source;
  if (!source.implemented) return AVAILABILITY.UNAVAILABLE;

  // Freshness gates everything below it.
  //
  // Two cases this catches, both of which used to read as healthy.
  // If nothing has ever arrived - a CAN interface that is down -
  // the signals object still holds the backend's model defaults,
  // which are a plausible idling engine. And if frames arrived and
  // then stopped - ignition off, connector shaken loose - the
  // values freeze at their last reading while live_fields still
  // lists every field that was ever seen, because it accumulates
  // and is never cleared.
  //
  // In both cases what is on screen is not measurement.
  if (!sourceStatus.fresh) return AVAILABILITY.UNAVAILABLE;

  // Two different sources simulate, and they say so differently.
  //
  // SimulatorSource is named 'simulation' and inherits the base
  // status(), which reports no mode at all. LatchingCanSource keeps
  // its own name - 'hondata_can_or_sim' - and reports mode
  // 'simulation' until the first real frame latches it.
  //
  // This used to test the name alone. The moment the Pi was switched
  // to SIGNAL_SOURCE=auto the name stopped matching, every signal
  // fell through to the live_fields test below, live_fields is an
  // empty (but truthy) Set before the latch - so every gauge on the
  // dash reported "no source" while the simulator was actively
  // driving it. Tach dark, speed dashed, on a dash whose whole
  // premise is that dashes mean something.
  if (source.name === 'simulation' || source.mode === 'simulation') {
    return AVAILABILITY.SIMULATED;
  }

  // Belt and braces for a latched CAN source that has gone quiet.
  //
  // The freshness test above is the primary defence and it is the
  // right one, but it depends on the backend letting the snapshot go
  // stale - and for a long time it did not, so this gate sat here
  // looking correct while never firing. deriveLinkState and
  // buildBootChecks both already treat 'stale' as lost; this was the
  // one consumer that did not, which is how it stayed hidden.
  if (source.mode === 'stale') return AVAILABILITY.UNAVAILABLE;

  if (!liveFields) return AVAILABILITY.UNKNOWN;
  return liveFields.has(signalKey) ? AVAILABILITY.LIVE : AVAILABILITY.UNAVAILABLE;
};

/**
 * Work out where the websocket lives.
 *
 * This is the bug that made the dash read OFFLINE while data was
 * arriving fine. The old fallback was window.location.host, which is
 * the port `serve` listens on. `serve` hands out static files and does
 * not proxy websockets, so the socket could never open there - while
 * axios, using REACT_APP_BACKEND_URL, talked to the backend happily.
 *
 * Order: an explicit REACT_APP_BACKEND_WS wins; otherwise derive from
 * the backend URL by swapping the scheme; only fall back to the page
 * origin when the backend URL is relative, which means something is
 * already proxying both.
 */
const resolveWsUrl = () => {
  const explicit = process.env.REACT_APP_BACKEND_WS;
  if (explicit) return `${explicit.replace(/\/$/, '')}/api/ws/vehicle-data`;

  if (/^https?:\/\//i.test(API_URL)) {
    const wsBase = API_URL.replace(/^http/i, 'ws').replace(/\/$/, '');
    return `${wsBase}/api/ws/vehicle-data`;
  }

  const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${window.location.host}/api/ws/vehicle-data`;
};

const numeric = (incoming, key) =>
  Number.isFinite(Number(incoming[key])) ? Number(incoming[key]) : DEFAULT_SIGNALS[key];

const sanitizeSignals = (incoming = {}) => ({
  ...DEFAULT_SIGNALS,
  ...incoming,
  rpm: numeric(incoming, 'rpm'),
  speed_mph: numeric(incoming, 'speed_mph'),
  gear: numeric(incoming, 'gear'),
  fuel_pct: numeric(incoming, 'fuel_pct'),
  coolant_temp_c: numeric(incoming, 'coolant_temp_c'),
  oil_pressure_psi: numeric(incoming, 'oil_pressure_psi'),
  battery_voltage: numeric(incoming, 'battery_voltage'),
  intake_air_temp_c: numeric(incoming, 'intake_air_temp_c'),
  throttle_pct: numeric(incoming, 'throttle_pct'),
  map_kpa: numeric(incoming, 'map_kpa'),
  boost_psi: numeric(incoming, 'boost_psi'),
});

const createSignalStore = (initialSignals) => {
  let state = initialSignals;
  const listeners = new Set();

  return {
    getState: () => state,
    setState: (next) => {
      state = sanitizeSignals(typeof next === 'function' ? next(state) : next);
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export const VehicleDataProvider = ({ children }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [transport, setTransport] = useState('connecting');
  const [connectionError, setConnectionError] = useState(null);
  const [sourceStatus, setSourceStatus] = useState(null);

  const signalStoreRef = useRef(null);
  const wsRef = useRef(null);
  const pollTimerRef = useRef(null);
  const pollInFlightRef = useRef(false);
  const lastDataAtRef = useRef(0);

  if (!signalStoreRef.current) {
    signalStoreRef.current = createSignalStore(DEFAULT_SIGNALS);
  }

  const signalStore = signalStoreRef.current;

  const markData = useCallback(() => {
    lastDataAtRef.current = Date.now();
  }, []);

  const fetchData = useCallback(async () => {
    // At 60Hz a slow response would otherwise stack requests on top of
    // each other until the Pi falls over.
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    try {
      const response = await axios.get(`${API_URL}/api/vehicle-data`);
      signalStore.setState(response.data);
      markData();
      setConnectionError(null);
    } catch (error) {
      setConnectionError(error.message);
    } finally {
      pollInFlightRef.current = false;
    }
  }, [markData, signalStore]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    if (pollTimerRef.current) return;
    setTransport('polling');
    fetchData();
    pollTimerRef.current = setInterval(fetchData, FALLBACK_POLL_MS);
  }, [fetchData]);

  // ---- liveness ----
  //
  // isConnected used to mean "the websocket is open", which reported
  // the dash as OFFLINE while polling was delivering data perfectly
  // well. It now means what the label on screen claims: data is
  // arriving.
  useEffect(() => {
    const timer = setInterval(() => {
      const live = Date.now() - lastDataAtRef.current < LIVE_WINDOW_MS;
      setIsConnected((prev) => (prev === live ? prev : live));
    }, LIVENESS_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  // ---- telemetry stream ----
  useEffect(() => {
    let disposed = false;
    let attempt = 0;
    let reconnectTimer = null;

    const scheduleReconnect = () => {
      if (disposed) return;
      attempt += 1;
      const delay = attempt > MAX_EAGER_ATTEMPTS
        ? IDLE_RETRY_MS
        : Math.min(RECONNECT_BASE_MS * 2 ** (attempt - 1), RECONNECT_MAX_MS);
      reconnectTimer = setTimeout(connect, delay);
    };

    function connect() {
      if (disposed) return;

      let socket;
      try {
        socket = new WebSocket(resolveWsUrl());
      } catch (error) {
        startPolling();
        scheduleReconnect();
        return;
      }

      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setTransport('websocket');
        setConnectionError(null);
        stopPolling();
      };

      socket.onmessage = (event) => {
        try {
          signalStore.setState(JSON.parse(event.data));
          markData();
        } catch (error) {
          setConnectionError(`Bad telemetry frame: ${error.message}`);
        }
      };

      socket.onerror = () => {
        // onclose always follows, so recovery is handled there. Doing
        // it here as well would start polling twice.
      };

      socket.onclose = () => {
        wsRef.current = null;
        if (disposed) return;
        startPolling();
        scheduleReconnect();
      };
    }

    // Poll immediately so the dash has data while the socket is still
    // deciding whether it can connect at all.
    startPolling();
    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      stopPolling();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [markData, signalStore, startPolling, stopPolling]);

  // ---- what is actually feeding us ----
  useEffect(() => {
    let cancelled = false;
    let consecutiveFailures = 0;

    const poll = async () => {
      try {
        const response = await axios.get(`${API_URL}/api/source-status`);
        if (cancelled) return;
        consecutiveFailures = 0;
        setSourceStatus(response.data);
      } catch (error) {
        if (cancelled) return;
        consecutiveFailures += 1;
        /* Held, not cleared, below the limit. Clearing on the first
         * failure is what made a blip look like a boot; leaving the
         * last good status in place for two polls keeps the gauges
         * steady through a hiccup, and the limit stops it becoming a
         * standing lie. */
        if (consecutiveFailures >= SOURCE_FAIL_LIMIT) {
          setSourceStatus(SOURCE_UNREACHABLE);
        }
      }
    };

    poll();
    const timer = setInterval(poll, SOURCE_STATUS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const liveFields = useMemo(() => {
    const fields = sourceStatus?.source?.live_fields;
    return Array.isArray(fields) ? new Set(fields) : null;
  }, [sourceStatus]);

  const availabilityFor = useCallback(
    (signalKey) => availabilityOf(sourceStatus, liveFields, signalKey),
    [liveFields, sourceStatus],
  );

  const providerValue = useMemo(
    () => ({
      isConnected,
      transport,
      connectionError,
      sourceStatus,
      availabilityFor,
      subscribeToSignals: signalStore.subscribe,
      getSignalsSnapshot: signalStore.getState,
    }),
    [availabilityFor, connectionError, isConnected, signalStore, sourceStatus, transport],
  );

  return <VehicleDataContext.Provider value={providerValue}>{children}</VehicleDataContext.Provider>;
};

const useVehicleContext = (hookName) => {
  const context = useContext(VehicleDataContext);
  if (!context) {
    throw new Error(`${hookName} must be used within a VehicleDataProvider`);
  }
  return context;
};

export const useVehicleData = () => {
  const context = useVehicleContext('useVehicleData');

  const signals = useSyncExternalStore(
    context.subscribeToSignals,
    context.getSignalsSnapshot,
    context.getSignalsSnapshot,
  );

  const criticalWarnings = useMemo(
    () => ({
      hasWarning: signals.oil_pressure_warning || signals.high_coolant || signals.check_engine,
      warnings: [
        signals.oil_pressure_warning && 'LOW OIL PRESSURE',
        signals.high_coolant && 'ENGINE OVERHEAT',
        signals.low_fuel && 'LOW FUEL',
        signals.check_engine && 'CHECK ENGINE',
      ].filter(Boolean),
    }),
    [
      signals.oil_pressure_warning,
      signals.high_coolant,
      signals.low_fuel,
      signals.check_engine,
    ],
  );

  return {
    signals,
    isConnected: context.isConnected,
    transport: context.transport,
    connectionError: context.connectionError,
    sourceStatus: context.sourceStatus,
    criticalWarnings,
  };
};

/**
 * The source status alone, without subscribing to the signal stream.
 *
 * useVehicleData also returns sourceStatus, but it subscribes to every
 * signal to do it, so a component that only cares whether the ECU is
 * being heard would redraw at streaming rates. Status changes at the
 * poll interval at most; this hook re-renders only when the context
 * value itself changes.
 */
export const useSourceStatus = () => {
  return useVehicleContext('useSourceStatus').sourceStatus;
};

/**
 * Subscribe to one signal. Prefer this over useVehicleData in widgets:
 * useVehicleData re-renders on every field change, which at streaming
 * rates means the whole tree redraws for a battery voltage tick.
 */
export const useVehicleSignal = (signalKey) => {
  const context = useVehicleContext('useVehicleSignal');

  return useSyncExternalStore(
    context.subscribeToSignals,
    () => context.getSignalsSnapshot()[signalKey],
    () => context.getSignalsSnapshot()[signalKey],
  );
};

/**
 * Subscribe to a derived value.
 *
 * The selector MUST return a primitive. Returning a fresh object or
 * array on each call makes useSyncExternalStore see a changed
 * snapshot every time it checks, and React will re-render forever.
 */
export const useVehicleDataSelector = (selector) => {
  const context = useVehicleContext('useVehicleDataSelector');

  return useSyncExternalStore(
    context.subscribeToSignals,
    () => selector(context.getSignalsSnapshot()),
    () => selector(context.getSignalsSnapshot()),
  );
};

/**
 * Whether a signal has a real source behind it right now.
 *
 * Returns one of AVAILABILITY. A gauge reading 40 PSI because that is
 * the model default, on a car with no oil pressure sender wired, is
 * worse than a gauge reading nothing.
 */
export const useSignalAvailability = (signalKey) => {
  const context = useVehicleContext('useSignalAvailability');
  return context.availabilityFor(signalKey);
};

/**
 * Is there something real behind this signal right now?
 *
 * The boolean form, for widgets that only need to decide between
 * drawing a value and drawing dashes. Simulated counts as available on
 * purpose: the simulator exists to make the dash provable on the
 * bench, and a bench full of dimmed gauges proves nothing.
 *
 * UNKNOWN also counts as available - it means we have not heard from
 * /api/source-status yet, which is not evidence of a problem, and
 * dimming on it would make the whole cluster flicker whenever that
 * poll misses.
 */
export const useSignalIsAvailable = (signalKey) =>
  useSignalAvailability(signalKey) !== AVAILABILITY.UNAVAILABLE;

/**
 * The same question asked about several signals at once.
 *
 * One context read and then plain mapping, rather than a hook call
 * per key: a caller choosing between eight possible warnings would
 * otherwise have to call a hook inside a loop, which is a lint error
 * even where the array is a fixed-length constant and the call order
 * never varies.
 *
 * Returns booleans in the order asked, matching useSignalIsAvailable
 * one for one - simulated and not-yet-known both count as available,
 * for the reasons given there.
 */
export const useSignalsAreAvailable = (signalKeys) => {
  const context = useVehicleContext('useSignalsAreAvailable');
  return signalKeys.map(
    (k) => context.availabilityFor(k) !== AVAILABILITY.UNAVAILABLE
  );
};
