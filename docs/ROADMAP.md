# ROADMAP.md

Milestones that can actually be met, each with the proof that closes it.

**Verified against:** the state of the system on 1 Jan 2027, 10:22 IST.

**The rule:** a milestone ships only with its proof attached. "It builds" is not proof, "the
page loads" is not proof, and a screenshot of a number nobody checked is not proof. Where a
milestone is done, the evidence is named. Where it is not, it says not started rather than
"in progress".

The order is bottom up on purpose: a terminal on top of nothing is a screenshot. The founder's
instruction on 1 Jan 2027 was a total system, so the layers come alive in sequence and each
one proves itself with real data before the next is built on it.

---

## M0. Baseline exists

**Status: done, 26 December 2026.** The evidence is a live deployment, not a repository.

Proof held: `https://shesha-terminal.onrender.com` answered with a live composite for four
assets from three venues on 1 Jan 2027 (`assets: 4, quotes: 12`, snapshot age 660 ms at read
time); eleven commits in `shesha-terminal`; a route walk script that fails if any asset page
renders empty (`scripts/routes.mjs`).

What it does not prove: that any of it is the product the founder now wants. On 1 Jan 2027 he
asked for the terminal built from scratch, so M0 is a baseline to learn from and to measure
the rebuild against, not a foundation to patch.

## M1. The rebuild has a spine

**Status: started 1 Jan 2027.** The repository `dakshpanchal22/shesha` was created and was
empty at 10:21 IST.

Closes when:

- a clean clone builds and runs with one documented command, on a machine that has never seen
  it;
- the layer boundaries in ARCHITECTURE.md exist as directories, with no layer reaching past
  its neighbour;
- this documentation set is in the repository and every document carries a
  `verified against` line naming a commit;
- the build is on free tier with no card, and the deployment path is written down before it is
  used.

## M2. Data layer, with provenance from the first row

**Status: not started.**

Closes when:

- at least four venues ingest, each with its own `venue_ts` where the venue publishes one, and
  a named `feed_id` per feed;
- the share of rows with a real venue timestamp is measured and printed, not assumed. Today
  one of three venues publishes no timestamp and that is invisible in aggregate;
- a venue that fails is shown as failed, with the reason, and never as a stale value;
- the instrument unit is explicit: USD and USDT quoted feeds are either converted, with the
  rate and its source named, or kept apart. Today they are silently mixed (DATA.md, defect 3);
- ingestion survives a restart without a gap that is not visible on screen.

## M3. Compute engine, with the method written down

**Status: not started.**

Closes when:

- the composite method is documented (weighting, outlier handling, per-venue staleness cutoff)
  in DATA.md and matches the code;
- a reconciliation test runs against live venues and fails loudly when the composite leaves
  the dispersion band it reports;
- every derived figure on screen is either served with its method documented or computed on
  the screen and labelled `derived`. Today that is spread and age, and nothing else;
- degradation is real: a composite resting mostly on delayed inputs is marked degraded, which
  it is not today (DATA.md, defects 1 and 2).

## M4. Storage that survives a cold start

**Status: not started.**

Closes when:

- bars and ticks persist, with a stated retention policy and a stated disk budget;
- cold start backfill is measured (the 26 Dec build measured 350 one-minute bars in about
  three seconds) and the number is repeated on the new stack;
- the store's growth is bounded on a free tier, and the plan for the day it is not is written
  down.

## M5. API and seats

**Status: not started.**

Closes when:

- the wire contract is a document in the repository, and the client's types are checked
  against it;
- a request without a seat is refused, a revoked seat is refused, and both are covered by a
  test that runs on demand;
- rate limits are stated with their numbers and enforced at the gateway, not the screen;
- no credential exists in any browser bundle or repository, and a check proves it.

## M6. Terminal

**Status: not started.** This is the layer the founder reads first.

Closes when:

- the chart engine is ours, with no third party charting library in the dependency tree, and
  a dependency check proves it;
- the chart supports the basics a desk needs before anything clever: timeframes, zoom and pan,
  crosshair with the stamp of the bar under it, and honest empty and failed states;
- a command line exists in every panel, with completion drawn from what the server actually
  served;
- every number carries its stamp on the same row, and a panel whose numbers cannot be traced
  is removed;
- phone and laptop both hold: screenshots at 390 px and 1680 px, taken by a script that waits
  for real rows rather than a sleep;
- the states a healthy stack never produces are reproducible on demand: lagged frames, revoked
  seat, engine down, empty history. Each has a capture, and no capture can be mistaken for
  live data.

## M7. Alerts

**Status: not started.**

Closes when:

- a rule fires on a real condition and the delivery path is named (in-app first, then whatever
  channel the founder approves);
- an alert states the value, the stamp behind it and the rule that fired, so it is checkable
  from a phone;
- a failed evaluation is not silent: no alert is not the same as no condition.

## M8. Run like a company

**Status: partly done.** This document set is the first half.

Closes when:

- PRODUCT, ARCHITECTURE, DATA, ROADMAP and CHANGELOG are in the repository and each one names
  the commit it was verified against;
- the changelog is written as changes land, with the reason, not reconstructed afterwards;
- a release is tagged, and the tag names what is in it and what is not;
- a documentation check exists that fails when a document's `verified against` commit is
  behind the code it describes, so the docs cannot drift quietly.

---

## What is explicitly not on this roadmap

Not because it is unwanted, but because it is not next and pretending otherwise would make the
roadmap fiction:

- perpetuals, funding, open interest, basis, options, liquidations, order book depth, news,
  on-chain data;
- licensed feeds and the gate that has to go in front of the desk before a licence tag ships;
- customer accounts, plans, metering, billing;
- a public API for third parties;
- the landing site, the launch film and the domain.

The founder decides when any of these moves up. Until then the roadmap stays this short.
