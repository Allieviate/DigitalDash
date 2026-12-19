"""What the phone is playing, for the slot under the tachometer.

Two streams arrive from the bridge on Android Auto's media channel:

  metadata   the track - title, artist, album
  playback   whether it is playing, and which app it came from

They are separate messages and they arrive at different times, so this
holds them separately and assembles an answer on demand, the same way
navigation does with its three.

HOW THIS DIFFERS FROM NAVIGATION

Navigation times out after ten seconds, because "turn left in 200
feet" stops being true almost immediately and goes on looking exactly
as authoritative as it did when it was true.

A track does not work like that. A six-minute song means six minutes
with no further metadata, and a paused one can sit unchanged for an
hour. Timing it out the way a turn is timed out would blank the slot
in the middle of every song.

So the honest expiry here is not elapsed time, it is whether the phone
is still there at all. The bridge runs inside autoapp; when autoapp
goes, nothing is playing on this dash any more, whatever the last
message said. That is what clears the slot, and the time limit below
is only a backstop for the case where autoapp is somehow still up and
the phone has stopped talking.

WHAT IS NOT HERE

track_progress. It is the one field in either message that is only
true at the instant it was sent, and nothing on the cluster draws a
progress bar. The bridge drops it for the same reason - see the
comment there.
"""

from __future__ import annotations

import threading
import time
from typing import Any, Dict, Optional

# PlaybackState, from MediaInfoChannelPlaybackData.proto.
STATE_NONE = 0
STATE_TRACK_CHANGE = 1
STATE_PLAY = 2
STATE_PAUSE = 3

_STATE_NAMES = {
    STATE_NONE: "none",
    STATE_TRACK_CHANGE: "changing",
    STATE_PLAY: "playing",
    STATE_PAUSE: "paused",
}

# The backstop described above. Long, because it is not trying to
# catch the end of a song - it is trying to catch a phone that stopped
# talking while autoapp stayed up, which should not happen and is not
# worth a short fuse. An hour of silence from a connected phone is
# strange enough that the slot should not keep asserting a track.
SILENT_AFTER_SECONDS = 3600.0

TEXT_LIMIT = 120


def _clean(text: Any, limit: int = TEXT_LIMIT) -> str:
    """A track name is going on a car's dash, from off the USB port.

    Same treatment as a street name: length-capped and stripped of
    control characters. These come from whatever an app wrote into a
    tag, which is less controlled than a road name rather than more.
    """
    if not isinstance(text, str):
        return ""
    out = "".join(ch for ch in text if ch == " " or ch.isprintable())
    return out.strip()[:limit]


class Media:
    """The current track, or nothing."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._track: Optional[Dict[str, str]] = None
        self._track_at = 0.0
        self._state = STATE_NONE
        self._source = ""
        self._state_at = 0.0
        self._last_event_at = 0.0

    # -- ingest ----------------------------------------------------

    def on_metadata(self, title: Any, artist: Any = "", album: Any = "",
                    now: Optional[float] = None) -> None:
        t = time.monotonic() if now is None else now
        clean_title = _clean(title)
        with self._lock:
            self._last_event_at = t
            self._track_at = t
            if not clean_title:
                # A track with no title is not a track. Spotify has
                # been seen sending an empty metadata message between
                # songs, and an empty line under the tachometer reads
                # worse than the slot going quiet.
                self._track = None
                return
            self._track = {
                "title": clean_title,
                "artist": _clean(artist),
                "album": _clean(album),
            }

    def on_playback(self, state: Any, source: Any = "",
                    now: Optional[float] = None) -> None:
        t = time.monotonic() if now is None else now
        with self._lock:
            self._last_event_at = t
            self._state_at = t
            try:
                self._state = int(state)
            except (TypeError, ValueError):
                self._state = STATE_NONE
            self._source = _clean(source, 40)

    def clear(self) -> None:
        """Android Auto has gone. Forget everything."""
        with self._lock:
            self._track = None
            self._state = STATE_NONE
            self._source = ""
            self._last_event_at = 0.0

    # -- read ------------------------------------------------------

    def snapshot(self, now: Optional[float] = None,
                 connected: bool = True) -> Dict[str, Any]:
        """The track to draw, or none.

        `connected` is whether Android Auto still has the screen. It is
        passed in rather than read here so this module stays a thing
        that can be tested without systemd, a launcher or a Pi - and so
        that the one caller that knows the answer is the one that
        supplies it.
        """
        t = time.monotonic() if now is None else now
        with self._lock:
            if not connected or self._track is None:
                return {
                    "track": None,
                    "state": _STATE_NAMES[STATE_NONE],
                    "source": "",
                    "connected": bool(connected),
                    "age_seconds": None,
                }

            age = max(0.0, t - self._track_at)
            if age > SILENT_AFTER_SECONDS:
                return {
                    "track": None,
                    "state": _STATE_NAMES[STATE_NONE],
                    "source": "",
                    "connected": True,
                    "age_seconds": round(age, 1),
                }

            return {
                "track": dict(self._track),
                "state": _STATE_NAMES.get(self._state, "none"),
                "source": self._source,
                "connected": True,
                "age_seconds": round(age, 1),
            }


media = Media()
