# How FRANK is versioned

Decided on a call, 2026-12-29, after the About page started
displaying a version number and the obvious question followed: where
did 0.1.0 come from, and what should it actually be?

The answer to the first part: nowhere. It is the `version` field in
`frontend/package.json`, which is Create React App's default and has
never been set to anything meaningful. The About page reports it
faithfully; there was simply nothing behind it.

---

## Not started yet — and that is deliberate

**The scheme below is agreed but is NOT in effect. `package.json`
stays at `0.1.0` and nothing is tagged until the layouts are
finished.**

The owner's call, and the reasoning is sound: *"let's start the whole
version thing after we've completed the final layout. So if we can
continue adding things after the final layout to all of the layouts,
then it starts changing version numbers... for now, we're still in
the beta stage of getting everything situated and getting the gauges
and their layouts situated."*

Which is right. Version numbers are a promise that a release means
something, and cutting `0.2.0` in the middle of a week where the
Twin Ring is being rebuilt, the notification has moved twice and the
telltales have shifted three times would make that promise false
immediately. A version that changes every few hours teaches people to
ignore it.

**The trigger:** the layouts are settled — the Default Layout
finished, and whatever the other clusters need to match it. From that
point the numbering starts and the rules below apply.

Until then the About page's **commit** is the thing to go by. It
already identifies any build exactly, which is what matters while
things are moving this fast.

---

## The scheme, for when it starts

Three numbers, `MAJOR.MINOR.PATCH`, with the major number tied to
what the dash can actually do rather than to how much has changed.

| version | what it means |
|---|---|
| **0.x.y** | on the bench. Anything starting with zero means "not released, still changing" |
| **1.0.0** | reading real CAN from a connected ECU. That is the point it stops being a mock-up and becomes an instrument cluster |
| **2.0.0** | installed in FRAN and driven |

The owner's framing, and it is the right instinct: the milestones
should be the moments the thing changes category, not the moments a
lot of work has happened.

### The middle and last numbers

- **MINOR** goes up when something new appears. The About page, the
  12/24-hour clock, the dial notification.
- **PATCH** goes up when something that already existed was broken
  and now is not. The blank-dash crash, the About page pointing at
  the wrong host.

Both reset the number to their right. After `0.2.3`, a new feature is
`0.3.0`, not `0.2.4`.

### They do not roll over

This came up directly and is worth stating plainly, because it is the
part that trips everyone: **after `0.9.0` comes `0.10.0`, then
`0.11.0`.** These are three independent counters, not digits in a
single number. There is no point at which you run out or have to
restart, so there is no need to plan for one.

### Not every PR is a bump

A PR is a unit of work; a version is a unit of release. Most PRs on
this project add something, and several usually land before a version
is cut at all — a night of ten PRs can be one version.

The question is never "how many PRs" but "what changed for someone
using it". Taking this week as the example, once numbering starts:

- #221 added the About page → MINOR
- #225 fixed it pointing at the wrong host → PATCH
- #223 and #224 moved some labels a few pixels → neither, on their
  own; they ride along with the next bump

---

## Tags, which is what makes it useful

The owner's reason for wanting this at all: *"it was good during this
version, what happened during this version... extra information to
help us backtrack to a specific point in time."*

A version number alone does not give you that. A **git tag** does:

```bash
# standing on the commit that is the new version
git tag -a v0.2.0 -m "Twin Ring redesign, About page, dial notice"
git push origin v0.2.0
```

Then `v0.2.0` names one exact commit forever. "It was fine in 0.2.0"
becomes something you can check out, diff against, or read the About
page of.

Three things then line up:

| | tells you |
|---|---|
| the **version** on the About page | which release the Pi is running |
| the **commit** on the About page | the exact build, between releases |
| the **tag** in git | where that release was, so you can go back |

The commit is already displayed. The tag is the piece that is
missing, and it arrives with the first real version.

---

## Codenames

Raised as an option, Android-style. Both can coexist and Android
itself does exactly this: real numbers underneath for tracking, a
name on the big ones for everything else.

So if it is wanted, codenames go on the **MAJOR** releases only —
`1.0.0` and `2.0.0` — and never replace the numbers. Honda engine
codes or trim names would fit the car. Undecided; nothing depends on
it.

Long serial-style versions were also considered and are the one
option worth avoiding: they carry no meaning you can read off them,
which is the whole point of the exercise here.

---

## Why the branch is not the version

`Version-3` is the third rewrite of the codebase. It is not the
application's version and the two should not be made to match.

The owner asked whether the redesign warranted a `Version-4`, on the
grounds that the cluster barely resembles what it was. The answer is
no, for two reasons:

- A new branch is for **throwing the old code out**, which is what
  happened going to Version-3. This is the same code getting better
  one PR at a time, and looking different is just progress.
- It has real costs. The Pi tracks `Version-3`, and the workflow that
  publishes the frontend only runs on pushes to `Version-3`. A new
  branch means changing both, for nothing.

If a milestone wants marking, the version number is where it goes —
once numbering has started.

---

## When the layouts are done

In this order, and not before:

1. Set `frontend/package.json` to the first real version.
2. Tag that commit and push the tag.
3. Decide whether the About page should show the tag as well as the
   commit.
