# Adding a signal to the dash

Written 2026-12-29, from the question: if something new gets wired into a
KPro input, does the dash pick it up on its own?

**No.** A KPro input shows up in the data stream as a number on a channel.
The dash sees a number. It does not know whether that is damper position,
boost, oil temperature or a door switch, so it does not know what symbol to
draw, where to put it, or when the value means something is wrong. Somebody
has to say so once.

Today "once" means about ten files.

## What it costs right now

`low_fuel`, `high_coolant` and `abs_warning` are each named in **ten files**,
frontend and backend, outside tests. `headlights` is in seven.

For a new boolean lamp:

| where | what it declares |
|---|---|
| `backend/signals.py` | the field exists |
| `backend/sources.py` | what sets it, and from what |
| `backend/server.py` | that it goes out over the API |
| `cluster/chrome.jsx` → `LAMP_CATALOGUE` | icon, severity, source, name, permanent |
| `components/hmi/WarningPanel.jsx` → `WARNING_CONFIG` | icon, label, colour, critical |
| `cluster/isoIcons.jsx` | the symbol itself, if it is not drawn yet |
| `components/hmi/Dashboard.jsx` | where on the Default Layout it goes |
| `contexts/VehicleDataContext.js` | availability |
| `components/hmi/SettingsTab.jsx` | whether it can be hidden |
| `cluster/gaugeNotice.jsx` | whether it takes over a dial, and the words |

A numeric gauge is worse: it also needs a scale, a danger band and a unit.

## The duplication that already exists

`LAMP_CATALOGUE` and `WARNING_CONFIG` both describe a lamp, and **seven lamps
are in both**: `ecu_link`, `check_engine`, `oil_pressure_warning`,
`high_coolant`, `brake_warning`, `abs_warning`, `airbag_warning`.

Each declares the icon. Each declares, in its own vocabulary, whether the
lamp means stop — `severity: 'stop'` on one side, `color: '#EF4444'` on the
other.

As of #237 `cluster/__tests__/lampTablesAgree.test.js` holds them in
agreement: same icon, same stop-or-not, and every difference between the two
tables declared with a reason. That is the precondition for merging them —
two tables that provably say the same thing can become one.

**#244 took the first real bite.** Of the fields that looked duplicated,
only one was:

| field | verdict |
|---|---|
| `permanent` / `PERMANENT_LAMPS` | genuine duplicate — **merged**, derives from the catalogue now |
| `icon` | duplicated for seven lamps, guarded by `lampTablesAgree`; left alone |
| `label` / `name` | caps for the dash, sentence case for settings — different audiences |
| `color` / `severity` | **not derivable** — the beams are `#4ADE80` green and `#60A5FA` blue with no severity |
| `critical` | unique, and not what it sounds like |

**`critical` controls whether a lit lamp pulses**, not whether it can be
hidden. A comment added in #238 claimed the latter and survived six PRs
before #244 corrected it. There is now a field map above `WARNING_CONFIG`
and a test holding it.

### The disagreement found by writing that test — now resolved

`check_engine` was `severity: 'caution'` on Track and `#EF4444` — red — on
the Default Layout. The two clusters were saying different things about the
same fault: Track said look into it, the Default Layout said stop.

Convention was on Track's side. An amber MIL is near-universal and means have
it looked at. Red is for faults that end a drive — oil pressure, brake,
coolant, airbag — all of which are red in both tables. The 10th-generation
Honda this cluster is modelled on uses amber.

**Settled in #238: amber on both**, on the owner's instruction to *"keep it
as factory as possible."* Factory is amber.

## Where this is going

The goal is that wiring something new becomes a setting, not a code change.
Two pieces:

1. **One description per signal.** A single registry entry carrying what the
   ten files carry between them: key, kind (boolean lamp / numeric gauge),
   symbol, severity, source channel, scale and danger band where it applies.
   `LAMP_CATALOGUE` is already most of this shape and is the natural base.

2. **A mapping screen.** Pick a KPro channel, say what it is, pick a symbol
   from the drawn set, set the thresholds. The dash writes it to settings and
   draws it from the registry.

Neither is started. Step 1's first moves are landed: the two tables are held
in agreement, and the one field that was genuinely said twice now derives.

## Related, not the same

A separate idea worth keeping distinct: **at boot, learn which sources are
actually reporting and bulb-check only those.** That is about not proving
lamps for hardware that is not fitted. It needs the same registry to be
useful, but it is not the same feature.

## Constraints that already apply

- A lamp with no symbol in `ISO_LAMP_ICONS` renders an **empty box**. That is
  how `airbag_warning` sat for months — live in the backend, severity `stop`
  on Track, un-hideable in settings, and absent from `WARNING_CONFIG`. It
  surfaced only when #230 finally asked it to draw. The cross-check test now
  fails on this.
- A lamp nothing feeds is drawn faint, not dark, because a dark telltale
  claims *checked, and fine*. Any new signal inherits that.
- **A bulb check is the exception.** During the startup self-test the claim
  is *this bulb works*, which is true whether or not a sender is wired, so
  it overrides both the hidden and the unmonitored rules.
- Nothing may be listed that has no signal behind it. Seatbelt, door, hood
  and parking brake are all absent for this reason, not by oversight.
