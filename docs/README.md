# Project documentation

The running record for FRANK, the digital cluster in FRAN.

**These files are the source of truth and live here, in git, on
`Version-3`.** They sync one way into the claude.ai Project, so the
Project's copies are a mirror — edit them here.

## Why they are in the repo

They used to live only in the Project, which has no history and no
undo. On 2026-12-30 a doc was deleted there and could not be
recovered, because nothing else held a copy. Git fixes that: every
change is a commit, every commit has a diff, and `git log docs/` is a
by-day record of what was decided when.

## What each one is

| file | what it holds |
|---|---|
| `project-state.md` | **Read this first.** Where the project stands, what is owed on the Pi, what is open, the full PR history and the settled decisions |
| `verification-lessons.md` | How this project verifies things, and every time it got that wrong. Read before claiming something works |
| `adding-a-signal.md` | The ten-file cost of adding a signal, and where the registry is going |
| `versioning.md` | The version scheme, agreed and deliberately not yet in effect |
| `default-layout-89.md` | The Neoclassical '89 spec — three dials. Partly built as of #240 |
| `comfort-layout.md` | The Comfort / Twin Ring centre-screen plan. Parked |

## Keeping them current

A doc is worth what its last update is worth. Two rules:

1. **State goes in `project-state.md`**, method goes in
   `verification-lessons.md`. When they drift apart the state doc
   wins, because it is the one read first.
2. **No dated continuations.** Three `project-state-<date>.md` files
   had accumulated by 2026-12-30 and were merged back into one. A new
   dated file is how a running record stops being read.
