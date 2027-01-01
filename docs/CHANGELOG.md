# CHANGELOG.md

What changed, when, and why. Newest first.

**The rule:** an entry says what changed and why it changed. A list of commit subjects is not
a changelog, and an entry written a month after the fact from memory is not evidence. Entries
here are dated and sourced: repository history where it exists, otherwise the decision or
message that produced the change.

---

## 1 January 2027

**The terminal is rebuilt from scratch.** The founder's instruction: "Our terminal from
scratch", followed by "create an total system of the kryto shesha", then documentation and
development as first class work, then "develop the total company, assign work to every ai
agent and start working like a big fintech company".

- Repository `dakshpanchal22/shesha` created as the home of the rebuild. Empty as of 10:21 IST.
- Scope set as the whole stack, bottom up: ingestion, compute, storage, API, terminal, alerts,
  all on free tiers with no card.
- This documentation set created (PRODUCT, ARCHITECTURE, DATA, ROADMAP, CHANGELOG, plus the
  documentation rule in `docs/README.md`). Written from the 26 December code and the live
  deployment, not from intentions.
- Decisions carried forward unchanged, because the founder already approved them and they are
  not reopened by a rebuild: dark theme with colour carrying meaning, institutional direction
  with retail indicators removed, our own chart engine with no third party charting library, a
  command line in every panel, provenance on every number, phone and laptop both, zero cost.

## 26 December 2026

The day the 26 December build became a real system rather than a screen: eleven commits
between 12:43 and 13:39 IST, all in `shesha-terminal`.

- `c62c653` First screen: desk with live composite, tape and provenance. Why: the terminal had
  to show served numbers with their stamps before it showed anything else.
- `c08227d` Chart panel, feeds panel, health through the gateway. Why: a price without a shape
  behind it is a ticker, and a desk needs to see whether the engine itself is alive.
- `b775920` Fix phone overflow: the strip was stretching the whole app. Why: the founder reads
  this on a phone first.
- `5e35bfe` Contract page, URL-encoded workspace layouts, and a fixture harness for the two
  states that never happen on a healthy stack. Why: a screen that cannot reproduce a lagged
  frame or a revoked seat cannot prove it handles either.
- `637c7ec` Quick Tunnel to put the terminal on a phone, and the reasoning written down. Why:
  the stack binds loopback by design and there was no free way to expose it without a card.
- `bd8fb7e` docs: remote access, the options and the reasoning for shipping the first link
  without a gate. Why: the decision would otherwise have to be reconstructed later, and the
  condition that reverses it (the first licensed feed) needed writing down before it happened.
- `44b7637` Desk command line: type where you want to go, tab completes, history walks. Why: a
  terminal without a command line is a dashboard.
- `7564ed7` Container shape for a free host, with the cold-start claim measured. Why: the
  claim that the engine backfills on start was only half true, so it was measured (350 bars in
  about three seconds) instead of asserted.
- `8bd5ecf` Change base image from debian to node:22-slim. Why: build weight and simplicity.
- `881a369` Contract page asks for its own bars; asset id forms named; history failures are
  loud. Why: the page had been rendering bars it never requested, which could look
  authoritative and be empty. This is the defect that produced `scripts/routes.mjs`.
- `358acc1` Add route walking script to validate asset pages. Why: a check that only loads the
  desk would have passed while contract pages were empty.

Also on 26 December, outside the terminal repository: the engine now appears on GitHub as
`shesha-engine` (private), and `shesha-blueprint` was created to hold a system diagram
generated from the source of both repositories (it was still empty on 1 January). The earlier
`shesha` and `crypto-terminal` repositories named in the December notes were gone from GitHub
by 1 January 2027; whether that was a rename or a delete and recreate is not established, and
nothing here depends on which.

## 15 December 2026

Rebuild from zero, at the founder's instruction: "start working on kryot shesha form zero and
keep in mind it should be bloomberg for crypto". Built the same evening: F1 to F12 function
screens, a per-panel command line with suggestions, multi-panel workspaces carried in the URL,
a contract page with cross-venue gap, eight alert types, a compare screen, and a phone layout.

## 14 December 2026

The previous build was deleted at the founder's order, in full: repository, live site,
Cloudflare Worker, D1 database and the v0.1.0 release. The repository `crypto-terminal` was
gone from GitHub by 1 January 2027. Its address still served a page on 1 January, which is one
of the defects listed in DATA.md.

## 13 December 2026

Institutional direction set. The founder: "this is an professional terminal it should not have
this basic indicator ... it should be used by institution", then "remove this classical
Indicators and all. We have to create it the bloomberg for crypto". The retail indicator stack
was deleted from the code, not hidden behind a toggle, and the dark theme with colour carrying
meaning replaced the earlier all-amber theme.

---

## How to add an entry

One entry per day that something changed, newest first. Say what changed, say why, and name
the evidence: a commit, a measurement, a decision with its date and source. If a change was
made to fix something that had been wrong, say what was wrong, because the next person to
touch it needs to know the failure mode, not just the fix.
