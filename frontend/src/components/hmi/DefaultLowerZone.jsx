import React from 'react';
import {
  Defs, LowerZone, MediaSlot, TripBlock, NotificationSlot, AndroidAutoButton,
} from '../../cluster/chrome';
import { NavGuidance } from '../../cluster/NavGuidance';
import { COLORS, FONT_NUM } from '../../cluster/theme';
import { NOTICE_DIM, NOTICE_FADE_MS } from '../../cluster/notifications';
import { useMedia } from '../../cluster/useMedia';
import { useNavigation } from '../../cluster/useNavigation';
import { useOdometer } from '../../cluster/useOdometer';
import { useSimulatedNotifications } from '../../cluster/useSimulatedNotifications';
import { useScreenHandoff } from '../../cluster/useScreenHandoff';
import { takeScreen } from '../../cluster/takeScreen';
import { convert, distanceUnitForSpeed } from '../../lib/units';
import { useUnit } from '../../lib/useUnit';

/**
 * The strip along the bottom of the Default Layout.
 *
 * The owner's idea, in his words: "I wanted to put some information
 * towards the bottom that really wasn't as important but still needs
 * to be there, so like either like notifications or something of the
 * sort", and then "if we can put things like a tracker or like a
 * police scanner or like Android Auto and applications like that,
 * down towards the bottom, where the notifications and stuff would
 * be, then that wouldn't block the turn by turn in the center."
 *
 * So: the lower-priority things live down here, and the middle stays
 * clear for navigation and the car.
 *
 * This REUSES Track's own lower zone rather than drawing something
 * that resembles it. LowerZone, MediaSlot, TripBlock and
 * NotificationSlot are the same components, in the same panel
 * coordinates, with the same three columns. That is the difference
 * between the two clusters agreeing and the two clusters looking
 * similar until one of them is changed - which is the drift that put
 * seven settings on one cluster and not the other, and that
 * settingsByCluster now exists to stop.
 *
 * Two of the three apps the owner named do not exist. There is no
 * tracker and no police scanner in this project, so there are no
 * tiles for them. An empty frame labelled with a feature that was
 * never built is a promise the dash cannot keep, and it is the same
 * mistake as a gauge reading a default. Android Auto is real, so
 * Android Auto is here.
 */

/* How far down the band sits relative to Track's.
 *
 * Track's lower zone starts at y=470. The Default Layout's dial
 * faces end at y=494, so drawn at Track's height this band would
 * cover the bottom arc of both dials. Dropping it to the dial line
 * puts it in the space that was empty anyway. */
/* The canvas this cluster is drawn for. App scales it as one piece
   to whatever the screen is; nothing in here should second-guess
   that by sizing itself in percentages. */
const DESIGN_W = 1920;
const DESIGN_H = 720;

const BAND_DROP = 26;

/* How far the dot pattern starts below the band's top edge.
 *
 * The dial faces end at y=494 and their unit labels sit just under
 * that, inside the band's first few pixels - so the pattern ran
 * through the lettering on both dials. Measured off the render
 * rather than guessed: the labels bottom out around y=502, which is
 * 6px into the band once BAND_DROP is applied. 16 clears them with
 * room, and costs nothing, because the band's content all sits
 * below y=540. */
const PATTERN_TRIM = 16;

/* The band's three columns, as Track divides them: 250-660,
   660-1270, 1270-1670. The left slot's centre is Track's, so the
   two clusters line up rather than nearly lining up. */
const MEDIA_CX = 452;
const MEDIA_CY = 532;
const CENTRE_CX = 960;
const CENTRE_CLOCK_Y = 590;

/* Where Android Auto sits: the centre column, which Track fills with
   its readout grid and this cluster leaves free. The band is the
   apps strip, so the one app that exists goes in it. */
/* The Android Auto mark follows the phone, the way the clock does.
 *
 * It was parked at a fixed 936,528 - close enough to the centre
 * clock to look deliberate while nothing was playing, and left
 * hanging in empty space the moment a track started and the clock
 * moved over to the media column. An indicator floating above
 * nothing is worse than one slightly off-centre.
 *
 * The owner asked for both halves of this separately: "that can sit
 * right above the time in the middle slot", and then, of the mark
 * while music is up, "it needs to be within that section".
 *
 * So there are two homes and the same test chooses between them as
 * chooses the clock's. Above the big centre clock with nothing
 * playing; above the track title, over the media column, when there
 * is. Centred on whichever column it is in, which 936 never was. */
const AA_CENTRE_X = CENTRE_CX;
const AA_CENTRE_Y = CENTRE_CLOCK_Y - 58;
const AA_MEDIA_X = MEDIA_CX;
const AA_MEDIA_Y = MEDIA_CY - 28;

const DefaultLowerZone = ({ clock = '' }) => {
  const media = useMedia();
  const nav = useNavigation();
  const odoMiles = useOdometer();
  const notice = useSimulatedNotifications();
  const handoff = useScreenHandoff();
  const distanceUnit = distanceUnitForSpeed(useUnit('speed'));
  const hasTrack = Boolean(media.track);

  const odo = Number.isFinite(odoMiles)
    ? `${Math.floor(convert('distance', odoMiles, distanceUnit)).toLocaleString()} ${distanceUnit}`
    : null;

  return (
    /* pointer-events-none, because this is a full-bleed stacked
       overlay and those swallow everything under them - that is what
       made the coolant and fuel gauges undraggable in edit mode. The
       one thing in here that takes a click turns them back on. */
    <div
      className="absolute top-0 left-0 z-10 pointer-events-none"
      style={{ width: DESIGN_W, height: DESIGN_H }}
      data-testid="default-lower-zone"
    >
      {/* Drawn at the design size in design pixels, not stretched to
          the canvas.
         *
         * It was width/height 100% over a 1920x720 viewBox, which
         * lines up with the rest of the cluster only while the canvas
         * is exactly that. Everything else here is laid out in fixed
         * design pixels - the pods are 560, the arrows sit on y=200 -
         * and App scales the whole canvas as one piece to fit the
         * screen. A percentage-sized SVG opts out of that: on a
         * shorter canvas it squashed its own 720 rows into the space
         * while the dials kept their 560, so the band climbed into
         * the dial faces and "No device connected" landed on top of
         * x1000r/min.
         *
         * Reproduced at canvas 1920x600 before changing anything. At
         * the design size it is wrong in the same way as everything
         * else when the canvas is wrong, which is the only kind of
         * wrong worth having. */}
      <svg
        viewBox={`0 0 ${DESIGN_W} ${DESIGN_H}`}
        width={DESIGN_W}
        height={DESIGN_H}
        aria-hidden="true"
      >
        <Defs />
        <g transform={`translate(0, ${BAND_DROP})`}>
          <LowerZone topTrim={PATTERN_TRIM}>
            {/* Everything the notice covers, in one group that fades.
                Same treatment as Track: the scrim alone cannot hide
                bright text on a black panel, so the band's own
                content steps back while a notice is up and comes
                straight back when it clears. */}
            <g
              style={{
                opacity: notice ? NOTICE_DIM : 1,
                transition: `opacity ${NOTICE_FADE_MS}ms ease`,
              }}
              data-testid="default-lower-content"
            >
              {/* Navigation takes this slot while it has something to
                  say and gives it straight back when it does not. A
                  turn beats a track. */}
              {nav && nav.guidance
                ? <NavGuidance cx={MEDIA_CX} cy={MEDIA_CY} nav={nav} />
                : <MediaSlot cx={MEDIA_CX} cy={MEDIA_CY} track={media.track} />}

              {/* The clock moves with the phone, which is what the
                  owner asked for: "when there is a device connected,
                  it goes away, and shows the time right below your
                  music... it can show the time right there."
                 *
                 * With nothing connected the left column has only a
                 * "No device connected" line that fades out, and the
                 * middle column is empty - so the clock takes the
                 * middle, large. With music playing the left column
                 * fills with title and artist and the clock tucks
                 * under them, and the middle is free for the
                 * navigation line.
                 *
                 * One clock either way. Two would be two things to
                 * disagree, and he caught that himself: "that also
                 * means the digital time readout that's right there
                 * shouldn't be there if there's a clock in the
                 * center." */}
              {hasTrack ? (
                <text
                  x={MEDIA_CX} y={MEDIA_CY + 58} fontFamily={FONT_NUM} fontSize="19"
                  textAnchor="middle" fill={COLORS.value}
                  data-testid="default-clock"
                >
                  {clock}
                </text>
              ) : (
                <text
                  x={CENTRE_CX} y={CENTRE_CLOCK_Y} fontFamily={FONT_NUM} fontSize="46"
                  textAnchor="middle" fill={COLORS.value}
                  data-testid="default-clock"
                >
                  {clock}
                </text>
              )}

              {/* Whole miles, like a factory odometer, and shown even
                  when every gauge around it has dashed out - the
                  mileage is history, not a reading. */}
              <TripBlock cx={1480} cy={548} odo={odo} />

              <g style={{ pointerEvents: 'auto' }}>
                <AndroidAutoButton
                  x={hasTrack ? AA_MEDIA_X : AA_CENTRE_X}
                  y={hasTrack ? AA_MEDIA_Y : AA_CENTRE_Y}
                  visible={handoff.state === 'background'}
                  onOpen={takeScreen}
                />
              </g>
            </g>

            {/* Last in the zone, so it draws over the media slot, the
                clock and the odometer - all of which it is
                deliberately covering. Outside the fading group, so
                the notice itself stays at full strength. */}
            <NotificationSlot note={notice} />
          </LowerZone>
        </g>
      </svg>
    </div>
  );
};

export default DefaultLowerZone;
