# FRANK's navigation bridge

Gets turn-by-turn out of Android Auto and into the cluster.

## Why this is small

openDsh's OpenAuto already decodes channel 11. `NavigationStatusService`
already handles all three navigation events, and already forwards each
one to an `IAndroidAutoInterface` — an extension point they built on
purpose, with a single registration call on `ServiceFactory`.

So this is not a patch to OpenAuto. It is one class implementing that
interface, plus two lines in `autoapp.cpp`. Nothing inside OpenAuto's
own logic changes, which means nothing to re-apply when they update.

```
phone ──USB──▶ OpenAuto ──IAndroidAutoInterface──▶ NavBridge
                                                      │ HTTP, loopback
                                                      ▼
                                              FRANK backend
                                                      │
                                                      ▼
                                              the cluster
```

## Installing

```sh
./apply.sh /opt/openauto/openauto      # path is the default; omit it
cd /opt/openauto/openauto/build && cmake .. && make -j2
```

`apply.sh` is idempotent — run it again after a `git pull` in the
openauto tree. It keeps `.frank-backup` copies of both files it edits,
and it refuses to touch a tree whose `IAndroidAutoInterface` lacks
`navigationTurnEvent`, rather than letting you find out forty minutes
into a build.

## Checking it without a phone

The backend endpoints work on their own:

```sh
curl -s -X POST localhost:8001/api/navigation/status \
     -H 'Content-Type: application/json' -d '{"status":1}'
curl -s -X POST localhost:8001/api/navigation/turn \
     -H 'Content-Type: application/json' \
     -d '{"maneuver_type":4,"maneuver_direction":1,"street_name":"Test St"}'
curl -s -X POST localhost:8001/api/navigation/distance \
     -H 'Content-Type: application/json' \
     -d '{"meters":402,"seconds":48,"unit":6}'
```

An arrow appears bottom left and clears itself ten seconds after you
stop posting. That exercises the whole chain except aasdk.

## Two things that shaped the code

**The callbacks run on OpenAuto's io_service strand** — the same one
carrying video and audio for the projected session. Blocking in one of
them stalls Android Auto itself. So nothing does I/O on the calling
thread; a worker does it, and the handoff is one slot per event type
rather than a queue.

The slots matter more than they look. A queue would normally never
grow, since distance events arrive about once a second. The case that
bites is the backend being slow or down: a queue would accumulate
turns that are already in the past, then drain them onto the dash in
order once it recovered. Slots cannot. What survives a stall is the
only thing worth showing — the latest.

**The street name arrives over a USB cable** on its way into a JSON
body. One malformed byte makes the whole document unparseable, and the
symptom of that is not a crash or a log line. It is navigation quietly
never working, for one driver, on one route, with nothing anywhere
pointing at a street sign as the cause. So the name is validated as
UTF-8, whole characters only, before it goes near a document.

## Testing it here

```sh
./test/run.sh
```

Stubs stand in for openauto and the three protobuf messages, using the
same accessor names protobuf generates. So the real bridge compiles
against the real call shapes and runs against a real socket —
everything except the aasdk link.

It covers the escaping, valid UTF-8 surviving, invalid UTF-8 being
dropped, the length cap, a 500-event burst neither blocking nor
producing 500 posts, turns always posting ahead of the distance behind
them, and no backend listening producing one warning rather than a
flood.

## Not wired up

`mediaPlaybackUpdate` and `mediaMetadataUpdate` come down the same
interface and are deliberately empty: there is no media endpoint yet,
and a half-built path that silently drops data is worse than an
obvious gap. When that endpoint exists, those two methods are the
whole job — track and artist for the media slot, free.

`setNightMode` is on the same interface, for when the dash-lighting
circuit is tapped.

OpenAuto asks the phone for a 256×256 turn image on every event, which
we ignore because FRANK draws its own arrows. Harmless, just USB
bandwidth; it is one line in `NavigationStatusService::fillFeatures`
if we ever want it gone.

## Superseded

`openauto-nav/` targets `android.car.cluster.navigation.NavigationStateProto`
— the Android **Automotive** OS cluster API, for an app running on an
Android head unit. That is a different protocol from what a phone
sends over USB, and it would not have compiled against this aasdk. Its
sixteen turn arrows were good and now live in
`frontend/src/cluster/arrows.jsx`. The rest is dead.
