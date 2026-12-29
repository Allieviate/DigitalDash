/*
 * The warning message printed on the face of a dial.
 *
 * The owner's brief, from three 10th-generation Honda photos: the
 * middle of the gauge fades, the ISO symbol and the words appear in
 * the dimmed field, the numerals stay bright and the TIP of the
 * needle still shows past the fade. "Fade out the center, like how
 * Honda does it, and still show the tip of the speedometer."
 *
 * Most of what can go wrong here is geometry, so most of this file
 * is arithmetic against the dial it draws into rather than assertions
 * about markup. The numbers on the left are GaugePod's and are
 * restated here deliberately: if someone moves the numerals inward,
 * these fail and say why.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import {
  GAUGE_NOTICES, NOTICE_PRIORITY, NOTICE_EXCLUDED, NOTICE_R,
  NOTICE_FADE_STOPS, SERVICE_CONTACT, pickNotice, noticeLines,
  noticeLayout, GaugeNotice,
} from '../gaugeNotice';
import { ISO_LAMP_ICONS } from '../isoIcons';
import { WARNING_CONFIG } from '../../components/hmi/WarningPanel';

/* GaugePod's own geometry, in its 100-unit viewBox. */
const R_NUM = 32;        // where the numerals sit
const R_TICK_MAJOR = 38; // inner end of the major ticks
const NEEDLE_TIP = 40;   // how far the needle reaches

describe('the fade clears the scale', () => {
  it('stops short of the numerals', () => {
    expect(NOTICE_R).toBeLessThan(R_NUM);
  });

  it('stops short of the ticks', () => {
    expect(NOTICE_R).toBeLessThan(R_TICK_MAJOR);
  });

  /* The point of the whole design. A fade that reached the needle's
     tip would take the reading off the dial to print a message,
     which is the trade this exists to avoid. */
  it('leaves the needle tip showing', () => {
    expect(NOTICE_R).toBeLessThan(NEEDLE_TIP);
    expect(NEEDLE_TIP - NOTICE_R).toBeGreaterThanOrEqual(8);
  });

  /* Soft-edged, not a disc. A flat circle at some opacity puts a
     hard rim across the face and reads as a sticker laid on the
     dial - the same fault the telltale glow had. */
  it('fades to nothing at its edge', () => {
    const last = NOTICE_FADE_STOPS[NOTICE_FADE_STOPS.length - 1];
    expect(last.offset).toBe('100%');
    expect(last.opacity).toBe(0);
  });

  it('is actually dark in the middle', () => {
    expect(NOTICE_FADE_STOPS[0].opacity).toBeGreaterThan(0.8);
  });
});

describe('which faults get the face', () => {
  it('shows the worst one when several are lit', () => {
    const n = pickNotice(['check_engine', 'oil_pressure_warning', 'abs_warning']);
    expect(n.type).toBe('oil_pressure_warning');
  });

  it('does not depend on the order they arrive in', () => {
    const a = pickNotice(['abs_warning', 'high_coolant']);
    const b = pickNotice(['high_coolant', 'abs_warning']);
    expect(a.type).toBe('high_coolant');
    expect(b.type).toBe('high_coolant');
  });

  it('shows nothing when nothing is lit', () => {
    expect(pickNotice([])).toBeNull();
    expect(pickNotice(null)).toBeNull();
  });

  /* Caught by rendering, not by reasoning. With the simulator
     feeding the bench the ECU-link lamp is amber by design, and the
     first build parked "No ECU link" across the speedometer and left
     it there - on a dash whose owner had just said the notifications
     were too in-your-face. A standing condition is furniture. */
  it('refuses the standing conditions', () => {
    for (const type of NOTICE_EXCLUDED) {
      expect(GAUGE_NOTICES[type]).toBeUndefined();
      expect(pickNotice([type])).toBeNull();
    }
  });

  it('excludes exactly the three that persist', () => {
    expect([...NOTICE_EXCLUDED].sort())
      .toEqual(['ecu_link', 'low_fuel', 'maintenance']);
  });

  it('keeps the table and the order in step', () => {
    expect([...NOTICE_PRIORITY].sort()).toEqual(Object.keys(GAUGE_NOTICES).sort());
  });

  it('puts the two stop-the-car faults first', () => {
    expect(NOTICE_PRIORITY.slice(0, 2))
      .toEqual(['oil_pressure_warning', 'high_coolant']);
  });
});

describe('the words', () => {
  it('tells you to stop when stopping is the next thing to do', () => {
    expect(noticeLines(pickNotice(['oil_pressure_warning']))).toContain('Stop safely');
    expect(noticeLines(pickNotice(['high_coolant']))).toContain('Stop safely');
  });

  /* The owner on Honda's wording: he IS the dealership, and on an
     aftermarket cluster a dealer would have nothing to say about
     this message anyway. */
  it('names the shop instead of a dealer', () => {
    const lines = noticeLines(pickNotice(['check_engine']));
    expect(lines).toContain(`Contact ${SERVICE_CONTACT}`);
    expect(lines.join(' ')).not.toMatch(/dealer/i);
  });

  it('never says dealer anywhere', () => {
    for (const type of NOTICE_PRIORITY) {
      expect(noticeLines(pickNotice([type])).join(' ')).not.toMatch(/dealer/i);
    }
  });

  /* A line of advice that obviously does not apply teaches people to
     skim the ones that do, so stop-faults get "Stop safely" and not
     both. */
  it('does not both tell you to stop and who to call', () => {
    const lines = noticeLines(pickNotice(['oil_pressure_warning']));
    expect(lines.join(' ')).not.toContain(SERVICE_CONTACT);
  });

  /* A notice that asks for neither gets neither. The empty-shop case
     is the `&& SERVICE_CONTACT` guard in noticeLines; it cannot be
     exercised from here without making the constant injectable, and
     an API widened for a test is a worse trade than this note. */
  it('adds nothing to a notice that asks for nothing', () => {
    expect(noticeLines({ lines: ['X'] })).toEqual(['X']);
  });

  it('says nothing for no notice', () => {
    expect(noticeLines(null)).toEqual([]);
  });

  /* Short enough to clear the numerals at the size it is drawn. At
     3.5 units a character runs roughly 0.6 units wide, so a line has
     to stay under about 16 to finish inside the fade. */
  it('keeps every line short enough to fit the fade', () => {
    for (const type of NOTICE_PRIORITY) {
      for (const line of noticeLines(pickNotice([type]))) {
        const halfWidth = (line.length * 3.5 * 0.6) / 2;
        expect(halfWidth).toBeLessThan(NOTICE_R);
      }
    }
  });
});

describe('the symbol is the lamp"s symbol', () => {
  it('draws a symbol that exists', () => {
    for (const type of NOTICE_PRIORITY) {
      expect(ISO_LAMP_ICONS[GAUGE_NOTICES[type].icon]).toBeDefined();
    }
  });

  /* The same drawing as the telltale on the band, not a second one.
     Two pictures of the same fault is how a cluster teaches you that
     its symbols do not mean anything in particular. */
  it('uses the same icon as the telltale for that fault', () => {
    for (const type of NOTICE_PRIORITY) {
      expect(GAUGE_NOTICES[type].icon).toBe(WARNING_CONFIG[type].icon);
    }
  });

  it('uses the same colour as the telltale for that fault', () => {
    for (const type of NOTICE_PRIORITY) {
      expect(GAUGE_NOTICES[type].color).toBe(WARNING_CONFIG[type].color);
    }
  });
});

describe('layout', () => {
  it('centres the block on the dial', () => {
    const one = noticeLayout(1, 50, 50);
    const three = noticeLayout(3, 50, 50);
    const span = (l, n) => [l.symY, l.firstBaseline + (n - 1) * l.lineHeight];
    for (const [l, n] of [[one, 1], [three, 3]]) {
      const [top, bottom] = span(l, n);
      expect(Math.abs((top + bottom) / 2 - 50)).toBeLessThan(3);
    }
  });

  it('grows downward and upward as lines are added', () => {
    expect(noticeLayout(3, 50, 50).symY).toBeLessThan(noticeLayout(1, 50, 50).symY);
  });

  it('keeps the whole block inside the fade', () => {
    const l = noticeLayout(3, 50, 50);
    expect(l.symY).toBeGreaterThan(50 - NOTICE_R);
    expect(l.firstBaseline + 2 * l.lineHeight).toBeLessThan(50 + NOTICE_R);
  });
});

describe('rendered', () => {
  let container;
  let root;

  beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });
  afterEach(() => {
    if (root) act(() => root.unmount());
    root = null;
    container.remove();
  });

  const draw = (notice) => {
    root = createRoot(container);
    act(() => root.render(
      <svg viewBox="0 0 100 100">
        <GaugeNotice notice={notice} cx={50} cy={50} idSuffix="speedo" />
      </svg>
    ));
  };

  it('draws nothing without a notice', () => {
    draw(null);
    expect(container.querySelector('[data-testid="gauge-notice"]')).toBeNull();
  });

  it('draws the fade at the radius it declares', () => {
    draw(pickNotice(['check_engine']));
    const fade = container.querySelector('[data-testid="gauge-notice-fade"]');
    expect(fade.getAttribute('r')).toBe(String(NOTICE_R));
  });

  it('draws the symbol and every line', () => {
    draw(pickNotice(['check_engine']));
    expect(container.querySelector('[data-testid="gauge-notice-symbol"]')
      .getAttribute('data-iso-icon')).toBe('mil');
    const lines = container.querySelectorAll('[data-testid^="gauge-notice-line"]');
    expect(lines.length).toBe(noticeLines(pickNotice(['check_engine'])).length);
  });

  it('names the fault it is reporting', () => {
    draw(pickNotice(['brake_warning']));
    expect(container.querySelector('[data-testid="gauge-notice"]')
      .getAttribute('data-notice')).toBe('brake_warning');
  });

  /* Two dials are on screen together and SVG gradient ids are global
     to the document, so a shared id means whichever mounted last
     silently wins for both - the lesson the gauge faces already
     learned. */
  it('gives its gradient an id of its own per dial', () => {
    draw(pickNotice(['check_engine']));
    const fill = container.querySelector('[data-testid="gauge-notice-fade"]')
      .getAttribute('fill');
    expect(fill).toContain('speedo');
  });
});
