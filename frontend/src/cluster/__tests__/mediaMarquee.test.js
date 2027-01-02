/**
 * A track title too long for its slot slides to show its end.
 *
 * The owner, once both dashes were finally showing a song: "Are we
 * able to do like a scroll if the song title's too long?" Until now a
 * long title was cut with an ellipsis at 380px, so the end of it was
 * simply unavailable.
 *
 * WHY THESE TESTS CAN EXIST AT ALL. jsdom implements neither
 * getComputedTextLength nor CSS animations, which is why FittedText
 * above it has always been tested only through its source text. But
 * getComputedTextLength can be stubbed on the prototype, and once it
 * is, every decision this component makes becomes observable: whether
 * it scrolls, how far, how long it takes, and what it does to the
 * anchor. Only the motion itself is invisible, and that is a keyframe
 * in index.css rather than anything this file decides.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import {
  ScrollingText,
  MediaSlot,
  marqueeDurationMs,
  MEDIA_SCROLL_PX_PER_SEC,
  MEDIA_SCROLL_MIN_PX,
} from '../chrome';

const MAX = 380;

/** Make every <text> measure `px` wide, whatever it contains. */
function stubTextWidth(px) {
  SVGElement.prototype.getComputedTextLength = function getComputedTextLength() {
    return px;
  };
}

afterEach(() => {
  delete SVGElement.prototype.getComputedTextLength;
});

function mountSvg(ui) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => { root.render(<svg>{ui}</svg>); });
  return {
    host,
    unmount: () => { act(() => { root.unmount(); }); host.remove(); },
  };
}

describe('marqueeDurationMs', () => {
  test('holds the speed still, not the duration', () => {
    /* The bug this is written against: a fixed duration means a title
       twice as long travels twice as fast, so the one needing the
       most reading time gets the least. Twice the distance must take
       twice as long. */
    const near = marqueeDurationMs(100);
    const far = marqueeDurationMs(200);
    /* Within a millisecond, not exactly: the result is rounded to
       whole milliseconds, so round(8333.33) doubled is 16666 while
       round(16666.67) is 16667. The tolerance is that rounding and
       nothing else - a real proportionality bug would be out by
       seconds, not by one. */
    expect(Math.abs(far - near * 2)).toBeLessThanOrEqual(1);
  });

  test('the speed it holds is the stated one', () => {
    /* Derived from the constant rather than restating a number: the
       glide is 30% of the cycle, so a cycle covers the distance at
       MEDIA_SCROLL_PX_PER_SEC during that 30%. */
    const overflow = 120;
    const cycleMs = marqueeDurationMs(overflow);
    const glideSeconds = (cycleMs * 0.30) / 1000;
    expect(overflow / glideSeconds).toBeCloseTo(MEDIA_SCROLL_PX_PER_SEC, 5);
  });

  test('nothing to travel means no animation at all', () => {
    expect(marqueeDurationMs(0)).toBe(0);
    expect(marqueeDurationMs(-40)).toBe(0);
    expect(marqueeDurationMs(NaN)).toBe(0);
    expect(marqueeDurationMs(undefined)).toBe(0);
  });
});

describe('ScrollingText', () => {
  test('a title that fits does not move, and stays centred', () => {
    stubTextWidth(MAX - 50);
    const { host, unmount } = mountSvg(
      <ScrollingText x={452} y={532} maxWidth={MAX} fontSize="19"
        textAnchor="middle">Short Name</ScrollingText>,
    );
    expect(host.querySelector('.media-marquee')).toBeNull();
    expect(host.querySelector('clipPath')).toBeNull();
    const text = host.querySelector('text');
    expect(text.getAttribute('text-anchor')).toBe('middle');
    expect(text.getAttribute('x')).toBe('452');
    unmount();
  });

  test('a title barely too wide takes the ellipsis rather than twitching', () => {
    /* A four-pixel overflow would otherwise slide back and forth for
       ever to reveal half a character, which reads as a rendering
       fault and puts a moving object in a driver's eye for nothing. */
    stubTextWidth(MAX + MEDIA_SCROLL_MIN_PX - 1);
    const { host, unmount } = mountSvg(
      <ScrollingText x={452} y={532} maxWidth={MAX} fontSize="19"
        textAnchor="middle">Just Over</ScrollingText>,
    );
    expect(host.querySelector('.media-marquee')).toBeNull();
    unmount();
  });

  test('a long title scrolls exactly its overflow, and no further', () => {
    const overflow = 140;
    stubTextWidth(MAX + overflow);
    const { host, unmount } = mountSvg(
      <ScrollingText x={452} y={532} maxWidth={MAX} fontSize="19"
        textAnchor="middle">Everything In Its Right Place (Remastered)</ScrollingText>,
    );
    const mover = host.querySelector('.media-marquee');
    expect(mover).not.toBeNull();
    /* Negative: it travels left to reveal the end. Exactly the
       overflow: one pixel more would pull the last glyph off the
       window it was supposed to bring into view. */
    expect(mover.style.getPropertyValue('--marquee-dx')).toBe(`${-overflow}px`);
    expect(mover.style.animationDuration).toBe(`${marqueeDurationMs(overflow)}ms`);
    unmount();
  });

  test('scrolling clips to the window and anchors to its left edge', () => {
    const overflow = 140;
    stubTextWidth(MAX + overflow);
    const { host, unmount } = mountSvg(
      <ScrollingText x={452} y={532} maxWidth={MAX} fontSize="19"
        textAnchor="middle">A Very Long Title Indeed</ScrollingText>,
    );
    const rect = host.querySelector('clipPath rect');
    expect(rect.getAttribute('width')).toBe(String(MAX));
    expect(rect.getAttribute('x')).toBe(String(452 - MAX / 2));

    /* The translate is measured from the left edge, so the anchor has
       to move there too - a middle anchor would slide the text half a
       window off before it started. The caller still passes
       textAnchor="middle" and this must win over it. */
    const text = host.querySelector('text');
    expect(text.getAttribute('text-anchor')).toBe('start');
    expect(text.getAttribute('x')).toBe(String(452 - MAX / 2));
    unmount();
  });

  test('two slots on screen get clip ids that are distinct and usable', () => {
    /* A clipPath that does not resolve fails OPEN: the text renders
       unclipped, straight across the gauges, which is the bug
       MEDIA_MAX_WIDTH exists to prevent. And two slots can be on
       screen at once, so the id has to differ per instance too.

       HONEST LIMIT, since break-testing found it: this does not
       verify the character filter in ScrollingText. React 18's useId
       returned ':r7:', whose colon breaks url(#...), but React 19 -
       measured at 19.2.4 here - returns '_r_0_', already valid. So
       the filter is a no-op today and removing it leaves this test
       green. What this does catch is the id going unusable any other
       way: a changed construction, or a future React that reverts to
       a punctuated format. */
    stubTextWidth(MAX + 140);
    const { host, unmount } = mountSvg(
      <>
        <ScrollingText x={452} y={532} maxWidth={MAX} fontSize="19">One</ScrollingText>
        <ScrollingText x={900} y={532} maxWidth={MAX} fontSize="19">Two</ScrollingText>
      </>,
    );
    const ids = [...host.querySelectorAll('clipPath')].map((n) => n.getAttribute('id'));
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) {
      expect(id).toMatch(/^marquee-[A-Za-z0-9_-]+$/);
      /* The reference has to actually find it. */
      expect(host.querySelector(`[clip-path="url(#${id})"]`)).not.toBeNull();
    }
    unmount();
  });
});

describe('MediaSlot', () => {
  test('the title scrolls and the artist does not', () => {
    /* One moving object in the corner of a driver's eye, not two. The
       title is the line that was asked about; the artist keeps the
       ellipsis. */
    stubTextWidth(MAX + 140);
    const { host, unmount } = mountSvg(
      <MediaSlot cx={452} cy={532}
        track={{ title: 'A Very Long Song Title', artist: 'A Very Long Artist' }} />,
    );
    const movers = host.querySelectorAll('.media-marquee');
    expect(movers).toHaveLength(1);
    unmount();
  });

  test('no phone, no marquee', () => {
    stubTextWidth(MAX + 140);
    const { host, unmount } = mountSvg(<MediaSlot cx={452} cy={532} track={null} />);
    expect(host.querySelector('.media-marquee')).toBeNull();
    unmount();
  });
});
