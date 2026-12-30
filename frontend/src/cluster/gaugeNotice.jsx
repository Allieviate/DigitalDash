import React from 'react';
import { ISO_LAMP_ICONS, ISO_VIEWBOX } from './isoIcons';
import { useCallback, useState } from 'react';
import { useSignalsAreAvailable } from '../contexts/VehicleDataContext';

/*
 * The warning message, printed on the face of a dial.
 *
 * Honda's own answer, and the owner's reference for it: on a 10th-gen
 * Civic the centre of the gauge fades out, the symbol and the words
 * appear in the dimmed field, and the numerals around the rim stay
 * bright with the TIP of the needle still showing past the fade.
 *
 * That last detail is the whole design, not a flourish. The needle is
 * how you read your speed, so blanking it to print a message would
 * trade one piece of information for another. Fading only the middle
 * costs nothing: the scale is painted at the rim and the needle
 * reaches past the fade, so the reading survives intact underneath
 * the message.
 *
 * The geometry below is measured against the dial this draws into
 * rather than guessed. In GaugePod's 100-unit viewBox the numerals
 * sit at r=32, the major ticks span r=38 to 44, and the needle runs
 * from the hub out to r=40. A fade of r=28 therefore clears every
 * numeral and every tick, and leaves the outer 12 units of needle -
 * close to a third of its length - in clear air. Widen this past 32
 * and it starts eating the scale.
 */
export const NOTICE_R = 28;

/* The fade, not a disc.
 *
 * Flat black at some opacity would put a hard circular edge across
 * the face, which reads as a sticker laid on the dial rather than as
 * the dial dimming. The gradient holds its darkness across the middle
 * and gives it up over the last third, so there is no edge anywhere -
 * the same reasoning that took the box-shadow off the telltales.
 */
export const NOTICE_FADE_STOPS = [
  { offset: '0%', opacity: 0.9 },
  { offset: '58%', opacity: 0.87 },
  { offset: '82%', opacity: 0.5 },
  { offset: '100%', opacity: 0 },
];

/* Who to talk to about it.
 *
 * Honda's wording is "See your dealer." The owner's objection is
 * exact and worth recording: he IS the dealership, and on an
 * aftermarket cluster a dealer would have nothing to say about this
 * message anyway. So the line names his shop instead.
 *
 * One constant, because it will become a setting the moment anyone
 * else runs this cluster - at which point an empty value has to drop
 * the line entirely rather than print a blank one. noticeLines below
 * already behaves that way, so that change is a settings read and
 * nothing else.
 */
export const SERVICE_CONTACT = 'MarCel';

/*
 * What each lamp says when it is the one being explained.
 *
 * Plain statements of what is wrong. No instruction the driver cannot
 * act on, and no wording that assumes a service network exists.
 *
 * `contact` marks the faults where another pair of eyes is the actual
 * next step. Low fuel and the service reminder do not get it: nobody
 * phones a shop because the tank is low, and a line of advice that
 * obviously does not apply teaches people to skim the ones that do.
 *
 * `stop` is for the two that mean stop the car. It is not advice
 * about who to call; it is the thing to do in the next minute.
 */
export const GAUGE_NOTICES = {
  oil_pressure_warning: {
    icon: 'oil',
    color: '#EF4444',
    lines: ['Oil pressure low'],
    stop: true,
  },
  high_coolant: {
    icon: 'temp',
    color: '#EF4444',
    lines: ['Engine temperature', 'high'],
    stop: true,
  },
  brake_warning: {
    icon: 'brake',
    color: '#EF4444',
    lines: ['Brake system', 'problem'],
    contact: true,
  },
  check_engine: {
    icon: 'mil',
    /* Amber, following its telltale.
     *
     * This was amber, then red in #216 to match a telltale that was
     * itself red, and is amber again now that the telltale has gone
     * back to the factory colour. The rule that moved it both times
     * is the one that matters: the dial and the band must not draw
     * the same fault in two colours, because colour is the fastest
     * thing the eye reads here and two answers is worse than
     * either. */
    color: '#F59E0B',
    lines: ['Engine management', 'problem'],
    contact: true,
  },
  abs_warning: {
    icon: 'abs',
    color: '#F59E0B',
    lines: ['ABS problem'],
    contact: true,
  },
};

/*
 * Three lamps deliberately absent from the table above: ecu_link,
 * maintenance and low_fuel.
 *
 * This was caught by rendering it rather than by reasoning about it.
 * With the simulator feeding the bench the ECU-link lamp is amber by
 * design - it is saying "these numbers are simulated", which is true
 * and worth knowing - and the first render parked "No ECU link"
 * across the speedometer and left it there. Permanently. On a dash
 * whose owner had just said the notifications were too in-your-face.
 *
 * The distinction that fixes it is not severity but DURATION. A
 * notice earns the middle of a dial when it reports something that
 * has gone wrong and wants acting on. The three above are standing
 * conditions: the link is simulated for as long as you are on the
 * bench, the service interval stays due until you service it, and
 * low fuel lasts the rest of the tank. A message that cannot be
 * resolved in the next few minutes becomes furniture, and furniture
 * across the speedometer is worse than no message at all - it trains
 * you to read past the one place faults appear.
 *
 * All three keep their telltale on the band, which is the right
 * channel for a condition that simply persists. ecu_link also keeps
 * its LIVE / SIM word underneath.
 */
export const NOTICE_EXCLUDED = ['ecu_link', 'maintenance', 'low_fuel'];

/*
 * Which one gets the face when several are lit.
 *
 * Severity order, and it is deliberately not the order the lamps sit
 * in on the band. The two that mean stop the car come first, then the
 * faults, then the reminders. A cluster that printed LOW FUEL over an
 * oil pressure warning because fuel happened to fire second would be
 * actively dangerous.
 *
 * One at a time. Honda cycles through several with a steering-wheel
 * control and prints ": Scroll" to say so; this cluster has no such
 * control yet, so it shows the worst one and the band still carries
 * every lit lamp. Cycling can come later without changing any of
 * this.
 */
/*
 * Above cranking, below idle.
 *
 * A K24 cranks around 200-300 rpm and idles near 750, so 400 sits in
 * the gap: it cannot be reached by the starter alone, and it is
 * cleared the moment the engine actually catches. Reading engine
 * speed rather than a separate "running" flag because rpm is already
 * on the dash and already from the ECU - a second signal would be a
 * second thing to go stale.
 */
export const ENGINE_RUNNING_RPM = 400;

export const NOTICE_PRIORITY = [
  'oil_pressure_warning',
  'high_coolant',
  'brake_warning',
  'check_engine',
  'abs_warning',
];

export function pickNotice(activeTypes) {
  if (!activeTypes) return null;
  const lit = activeTypes instanceof Set ? activeTypes : new Set(activeTypes);
  const type = NOTICE_PRIORITY.find((t) => lit.has(t) && GAUGE_NOTICES[t]);
  return type ? { type, ...GAUGE_NOTICES[type] } : null;
}

/* The printed lines, contact line included when it applies.
 *
 * Returned as one list so the caller never has to know which notices
 * carry a trailing line - and so an empty SERVICE_CONTACT drops the
 * line rather than printing "Contact ." at the bottom of the dial.
 */
export function noticeLines(notice) {
  if (!notice) return [];
  const out = [...notice.lines];
  if (notice.stop) out.push('Stop safely');
  else if (notice.contact && SERVICE_CONTACT) out.push(`Contact ${SERVICE_CONTACT}`);
  return out;
}

/*
 * The notice to print right now, or null.
 *
 * An unmonitored lamp cannot raise one. The band already draws those
 * faint rather than dark, because a dark telltale is a claim -
 * "checked, and fine" - and for BRAKE and ABS that claim is currently
 * false, nothing being wired to them yet. Printing "Brake system
 * problem" across the speedometer would be the same false claim with
 * the volume turned up, and it is the sort a driver acts on.
 *
 * So the test is the one the lamp itself uses: lit AND something
 * behind it. The day a brake sender exists this starts working with
 * no change here.
 */
export function useGaugeNotice(signals) {
  const available = useSignalsAreAvailable(NOTICE_PRIORITY);
  const rpmAvailable = useSignalsAreAvailable(['rpm'])[0];
  const [dismissed, setDismissed] = useState(() => new Set());

  const lit = signals
    ? NOTICE_PRIORITY.filter((type, i) => Boolean(signals[type]) && available[i])
    : [];

  /*
   * Nothing takes over the speedo face until the engine is running.
   *
   * Key on, engine off, the oil pressure lamp lights because there
   * genuinely is no oil pressure - the pump is not turning. That is
   * correct and the lamp should say so. But oil pressure is one of
   * the two faults that paint "Stop safely" across the middle of the
   * speedometer, so without this the dash would throw its most
   * serious message every single time the key went on. A warning
   * that fires on every start is a warning the owner learns to look
   * past, which is the opposite of what it is for.
   *
   * The same holds for the others at key-on: the ECU deliberately
   * lights check engine to prove the bulb, ABS stays lit until it
   * sees road speed, and the brake lamp is on because the parking
   * brake is. All normal, none of them worth a full-face message
   * while the car is sitting still.
   *
   * The LAMPS are untouched by this. They keep telling the truth at
   * key-on, and anything with a real fault behind it is still lit
   * when the engine catches - the notice simply waits until there is
   * a running engine to warn about.
   *
   * SUPPRESSED ONLY ON EVIDENCE
   *
   * The test is "rpm is available AND below the threshold", not "rpm
   * is below the threshold". If the ECU link is down, rpm reads as
   * nothing and the first form would silence every dial notice on
   * the dash for the rest of the drive - a missing sensor muting the
   * warnings, which is the failure this project keeps writing rules
   * against. Not knowing whether the engine is running is not the
   * same as knowing it is not.
   */
  const running = !rpmAvailable
    || (signals ? (signals.rpm ?? 0) >= ENGINE_RUNNING_RPM : true);

  const notice = running
    ? pickNotice(lit.filter((t) => !dismissed.has(t)))
    : null;

  /* Tapping is the only way to acknowledge one.
   *
   * The owner, on the difference from the car this is modelled on:
   * "the 10th gen has buttons to get rid of the notifications or to
   * hide the notifications temporarily. We don't have that. We don't
   * have buttons. So unless you tap the screen where that
   * notification is... it'll just stay there."
   *
   * So the notice itself is the button.
   *
   * It comes back on the next key start and not before. His call,
   * and the reasoning is the right one: "not after a while because
   * that'll become annoying for the user... upon every key start. It
   * comes back, or whenever the Pi restarts."
   *
   * Which is why this is plain component state and nothing is
   * written to disk. The dash is reloaded by the kiosk on every
   * start, so "until the next key start" IS the lifetime of this
   * state - no expiry to tune, no stored flags to go stale, and no
   * way for a dismissal to outlive the drive it was made on.
   *
   * It deliberately does NOT clear when the fault clears. A check
   * engine light that flickers off and back on would otherwise
   * re-announce itself mid-drive, which is the annoyance he asked to
   * avoid, and the telltale on the band never went out anyway.
   *
   * The two that mean stop the car cannot be dismissed at all. A
   * message you can wave away is a message that gets waved away, and
   * low oil pressure waved away at speed is an engine. */
  const dismiss = useCallback(() => {
    const t = notice && notice.type;
    if (!t || GAUGE_NOTICES[t]?.stop) return;
    setDismissed((prev) => {
      if (prev.has(t)) return prev;
      const next = new Set(prev);
      next.add(t);
      return next;
    });
  }, [notice]);

  if (!notice) return null;
  return { ...notice, dismissable: !notice.stop, dismiss };
}

/* Where the symbol and each line sit inside the fade.
 *
 * Laid out from the middle rather than from a fixed top, so a
 * one-line notice is centred instead of hanging from the symbol with
 * empty space under it.
 */
/* Sized against the numerals, not against the space available.
 *
 * The first render filled the fade: "Engine management" ran out to
 * r=24 and collided with the 20 and the 140 on the scale, which is
 * the in-your-face fault the owner was objecting to in the first
 * place, reproduced faithfully in a new place.
 *
 * Honda's own proportion is the guide - on the reference photo the
 * message block is roughly a third of the dial's width, not most of
 * it. At 3.5 units a seventeen-character line runs about 35 units
 * wide, so it stops around r=18 and leaves clear air between the
 * last letter and the first numeral at r=32.
 *
 * Keeping it narrower than the fade is what makes the fade read as
 * depth rather than as a box with writing in it. */
const SYM = 13;
const LINE_H = 4.8;
const SYM_GAP = 2.8;
const FONT = 3.5;

/* The contact line is secondary and is drawn so.
 *
 * It answers "what now", which matters less in the first second than
 * what is wrong. Same size, slightly held back, so the eye takes the
 * fault first and the instruction second without having to re-read
 * the block to work out which is which. */
const TRAILING_OPACITY = 0.72;

export function noticeLayout(lineCount, cx, cy) {
  const textH = lineCount * LINE_H;
  const totalH = SYM + SYM_GAP + textH;
  const top = cy - totalH / 2;
  return {
    symX: cx - SYM / 2,
    symY: top,
    symSize: SYM,
    firstBaseline: top + SYM + SYM_GAP + LINE_H / 2,
    lineHeight: LINE_H,
  };
}

/*
 * Drawn into the dial's own coordinate space, not as a nested <svg>.
 *
 * The glyphs are authored in a 200-unit box and this dial is 100
 * units across, so the symbol is scaled by a transform on a group.
 * `fill="currentColor"` with the colour set on the group is what the
 * standalone IsoLampGlyph does too - the outlined symbols set their
 * own `fill="none"` and stroke with currentColor, so colouring the
 * group feeds both kinds without flattening the outlined ones into
 * blobs.
 */
export const GaugeNotice = ({ notice, cx, cy, idSuffix }) => {
  if (!notice) return null;
  const Sym = ISO_LAMP_ICONS[notice.icon];
  const lines = noticeLines(notice);
  const trailing = Boolean(notice.stop || (notice.contact && SERVICE_CONTACT));
  const { symX, symY, symSize, firstBaseline, lineHeight } = noticeLayout(
    lines.length, cx, cy
  );
  const fadeId = `notice-fade-${idSuffix}`;

  return (
    <g data-testid="gauge-notice" data-notice={notice.type}>
      <defs>
        <radialGradient id={fadeId} gradientUnits="userSpaceOnUse"
          cx={cx} cy={cy} r={NOTICE_R}>
          {NOTICE_FADE_STOPS.map((s) => (
            <stop key={s.offset} offset={s.offset}
              stopColor="#000" stopOpacity={s.opacity} />
          ))}
        </radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={NOTICE_R} fill={`url(#${fadeId})`}
        data-testid="gauge-notice-fade" />

      {/* The tap target, over the fade and under nothing.
          Drawn as a filled transparent circle rather than relying on
          the text: a finger on a car dashboard is wider than a line
          of 3.5px type, and aiming at the words would mean missing
          most of the time. */}
      {notice.dismissable && notice.dismiss && (
        <circle
          cx={cx} cy={cy} r={NOTICE_R}
          fill="transparent"
          style={{ cursor: 'pointer', pointerEvents: 'auto' }}
          onClick={notice.dismiss}
          data-testid="gauge-notice-dismiss"
        />
      )}

      {Sym && (
        <g
          transform={`translate(${symX},${symY}) scale(${symSize / ISO_VIEWBOX})`}
          fill="currentColor"
          style={{ color: notice.color }}
          data-testid="gauge-notice-symbol"
          data-iso-icon={notice.icon}
        >
          <Sym />
        </g>
      )}

      {lines.map((line, i) => (
        <text
          key={line}
          x={cx}
          y={firstBaseline + i * lineHeight}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#FFFFFF"
          opacity={i === lines.length - 1 && trailing ? TRAILING_OPACITY : 1}
          style={{
            /* The dial's own three-digit numerals are 5px here, and
               the message must not outshout the scale it is printed
               over. */
            fontSize: `${FONT}px`,
            fontFamily: "'Orbitron', sans-serif",
            fontWeight: 500,
            letterSpacing: '0.02em',
          }}
          data-testid={`gauge-notice-line-${i}`}
        >
          {line}
        </text>
      ))}
    </g>
  );
};

export default GaugeNotice;
