# PRODUCT.md

What Krypto Shesha is, who it is for, and what it refuses to be.

**Verified against:** `shesha-terminal` commit `358acc1` (26 Dec 2026) and the live
deployment at `https://shesha-terminal.onrender.com` read on 1 Jan 2027 at 10:21 IST.
The system is being rebuilt from scratch from 1 Jan 2027; see ROADMAP.md. Every claim
below that the rebuild has not yet reproduced is marked.

**The rule for this document:** it is written from code, not from intentions. Where this
page and the code disagree, the code is right, this page is wrong, and the disagreement
is a defect to report.

---

## What it is

A digital assets terminal. One screen that shows, for each asset, a composite price built
from several venues, with the stamp behind every number on the same row as the number:
the venue, the feed, the venue's own timestamp, the time the engine received it, the
latency between them, the licence tag and the quality flag.

The positioning line, in the product and in the founder's own words: **"A digital assets
terminal"**.

It is read only by construction. The engine's API accepts `GET` only, the terminal has no
order path, no wallet and no key handling anywhere in it (`README.md`, "Two rules the
screen is built around"; `server/desk.ts` rejects any non-`GET` on `/v1/*` with `405`).

The claim the product is built on is narrow and checkable: a professional can look at any
number on this screen and see where it came from, and can tell a stale or degraded number
from a live one without trusting the screen.

## Who it is for

The founder named the audience: institutions, HFT and big banks, plus some retail traders.

The build targets **professional traders and small funds first**, then banks, with retail
served lightly. The reason is practical rather than aspirational: a browser terminal cannot
serve HFT latency, banks buy slowly and need procurement and licensed data, and retail does
not pay for a terminal. That ordering was put to the founder and not contested; it is
recorded here so it stays visible and can be changed by him, not by drift.

## What ships today

Verifiable against the live deployment, not just the repository:

- **Four assets** (BTC, ETH, SOL, XRP against USD) with a composite price each, from three
  venues: Coinbase, Kraken, OKX. `/v1/health` reported `assets: 4, quotes: 12` on 1 Jan 2027.
- **Desk screen**: market strip, tape (bid/ask per venue, newest first, from a live socket),
  provenance panel for the selected asset, feeds panel (one row per venue).
- **Series chart**: one-minute bars from the engine's store, drawn on a canvas with no
  charting library.
- **Contract page** (`#/contract/BTC-USD`): every figure carries its stamp in the same row;
  quotes, composite stamps and the last bar each broken out.
- **Workspaces in the URL** (`#/ws?left=series&right=provenance`): a layout is a link, so a
  desk shares a screen by pasting it.
- **Command line** in every screen: type where you want to go, Tab completes from what the
  engine actually served, history walks with the arrow keys, unknown commands are refused
  with a reason.
- **Failure states shown as states**: `LIVE`, `BEHIND` (frames dropped for this seat),
  `STALE` (snapshot older than 5s), `SEAT REFUSED`, `ENGINE DOWN`, `RECONNECTING`
  (`src/main.ts` `paintStatus`).

## What it deliberately never does

These are standing rules, carried from the previous build's product document and not
reopened:

1. Never places an order.
2. Never holds keys.
3. Never gives advice.
4. Never fabricates a number.
5. Never hides a limit.
6. Never needs a paid key.
7. Never asks to be trusted.

Rules 4 and 5 are the ones the architecture is shaped around, and they are why the product
is unusual: most terminals show a price and hope you believe it. This one shows the price
and the evidence for it, including when the evidence is weak.

## What is not built

Stated plainly, because rule 5 applies to this page too:

- **One asset class, one instrument type.** Spot only, four assets, three venues. No
  perpetuals, funding, open interest, basis, options, order book depth, liquidations,
  news, on-chain data or macro.
- **No alerts.** Nothing notifies anyone of anything.
- **No accounts.** One seat token, held server side by the desk process. No sign up, no
  per user entitlement, no session, no audit trail of who looked at what.
- **No export, no API for customers.** The engine API exists and is public in the deployed
  shape, but it is not a product surface: no keys, no rate plan, no documentation for
  third parties.
- **No licensed data.** Every feed is a public venue feed tagged `public`.
- **No chart engine to speak of.** What exists is a canvas candle sketch: no timeframes,
  no zoom or pan, no drawing tools, no replay, no indicators. The founder's requirement is
  an own chart engine with no third party library, which is a build item, not a tweak.
- **No persistence of user state.** Layouts live in the URL, command history in
  `localStorage`. Nothing is stored per person.
- **No company surface.** No site, no pricing, no terms, no support path, no status page.

## What it is not

- Not a trading bot and not a signal service. Nothing here tells anyone what to do.
- Not a data vendor yet. A public URL is not a distribution business.
- Not a dashboard. The distinction matters: a dashboard shows you the numbers it decided
  you want. A terminal takes a command and gives you the number plus its evidence.

## How success is measured

Not by feature count. By these, in order:

1. **Traceability.** Every figure on screen can be traced to a served stamp. A figure that
   cannot is removed, not explained.
2. **Honest failure.** Every failed fetch, dropped frame, refused seat and empty result is
   visible as itself. No plausible-looking value in place of a failure.
3. **Correctness under load.** The composite agrees with the venues it came from, within
   the dispersion it reports.
4. **Works on a phone.** The founder reads the terminal on a phone first.
5. **Zero cost.** Free tiers only, no card anywhere. This is a standing constraint from the
   founder, not a preference.
