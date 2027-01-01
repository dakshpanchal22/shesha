# DATA.md

Where every number on screen comes from, what it means, and what its source cannot tell you.

**Verified against:** `shesha-terminal` commit `358acc1` (26 Dec 2026), and the live
deployment `https://shesha-terminal.onrender.com` read on 1 Jan 2027 between 10:20 and 10:22
IST. The raw responses quoted in the appendix were fetched from that deployment at that time.

**The rule this document exists to enforce:** no number appears on screen that this document
cannot trace to a source. If a panel shows something this page cannot explain, the panel is
wrong. If this page claims something the code does not do, this page is wrong. Report either
case instead of smoothing it over.

**Status of the system:** the stack below is the 26 December build. A from-scratch rebuild
started on 1 Jan 2027 (see ROADMAP.md), and every claim here has to be re-verified against
it. The sources, the field names and the limits are expected to carry over; the numbers are
not.

---

## The chain

```
venue public feed  →  capture (engine)  →  SQLite store  →  serve  →  gateway  →  desk  →  screen
       venue_ts            received_ts        bars_1m,       /v1/*     seat +       proxy     render
   (venue's own clock)   (engine's clock)     ticks                    filter
```

Three clocks exist in that chain and they are never merged:

- `venue_ts`, the venue's own timestamp. Nullable, and null only when the venue publishes
  none (`src/engine/types.ts`).
- `received_ts`, when the engine received the value. Always present.
- `generated_at`, the engine's snapshot time on the envelope. Snapshot age is measured from
  it, never from when the screen rendered (`src/main.ts`, `snapshotAgeMs`).

`latency_ms` is `received_ts - venue_ts`, shown raw, including negative values, which mean
the venue's clock is ahead of the engine's. The screen does not correct it (`src/ui/format.ts`,
`latency`).

## Every figure on screen

| Figure on screen | Field | Computed where | Source of truth | What it cannot tell you |
|---|---|---|---|---|
| Composite price per asset (strip, provenance header, contract summary, `quote` output) | `MarketRow.price` | Engine. Not recomputed on screen: the tooltip says "composite price served by the engine; this screen does not recompute it" | The contributing venue quotes in `MarketRow.provenance` | The weighting and outlier rules are the engine's and are not visible from here. It is not a mid, not a VWAP and not an average of what the screen displays unless the engine says so in its `docs/wire.md` |
| Number of venues behind a composite | `provenance.length` | Screen, by counting the served stamps | The stamps themselves | Count of stamps, not of independent sources: two venues quoting the same underlying liquidity still count twice |
| Dispersion | `MarketRow.dispersion_bps` | Engine | Spread of the contributing quotes | It is a dispersion of inputs, not a tradable spread. It is computed over stamps of mixed quality (see limits) |
| `degraded` and the reason line | `MarketRow.degraded`, `degraded_reason` | Engine | Engine's own rule | No row was `degraded` in any observation made for this document, so the rule that sets it has never been seen firing |
| Row quality badge on the strip | `MarketRow.quality` (or `degraded`) | Engine | Per-stamp `quality` | The value is `composite`, which is a kind label, not a freshness claim. See defect 1 |
| Venue bid and ask | `TapeRow.bid`, `TapeRow.ask` | Venue, passed through untouched | The venue's own feed | Size is not shown. Nothing here says how much is available at that price |
| Spread, `SPR bps` | Derived on screen | `spreadBps(bid, ask)` = `(ask - bid) / mid * 10_000` (`src/ui/format.ts`) | The served bid and ask | Mid-relative, size-blind, and only as good as the two served numbers. Labelled `derived` in the UI |
| `LAT ms` | `Provenance.latency_ms` | Engine | `received_ts - venue_ts` | Null when the venue publishes no timestamp. Includes engine clock skew against the venue. Negative means the venue clock is ahead |
| `VENUE TS` | `Provenance.venue_ts` | Venue | The venue's own clock | A dash means the venue publishes none in the feed as served. The tape falls back to `received_ts` for that row and the cell title says so (`src/main.ts`, `updateTapeRow`) |
| `RECEIVED` | `Provenance.received_ts` | Engine | Engine clock | When the engine got it, not when the screen did |
| `FEED` | `Provenance.feed_id` | Engine config | The configured feed, e.g. `coinbase.spot` | The unit a licence attaches to, so it must stay stable once a licence exists |
| `LIC` and the header `LICENCE` line | `Provenance.licence_tag`; header unions the tags of visible rows | Engine; header derived on screen | Engine's feed config | All feeds observed are `public`. No licensed feed exists in the stack |
| `Q` badge, `RT` / `DLY` / `CMP` | `Provenance.quality` | Engine | The engine's own classification | Three values only. `delayed` covers both "the venue is slow" and "the venue gives us no timestamp", which are different problems |
| Bar OHLC and `SAMPLES` | `SeriesRow.open/high/low/close/samples` | Engine, from `bars_1m` | The store, filled by `capture` | One venue per asset, not a composite. `samples` says how many observations went into the bar, which is the only signal of bar quality on screen |
| Bar source and quality (chart meta, contract HISTORY block) | `SeriesRow.provenance` | Engine | The store | Bars carry a receipt stamp, not a venue timestamp: `venue_ts` is null on every bar observed. The chart meta states this in its tooltip |
| `SNAPSHOT AGE` | `now - generated_at`, stalest of the two feeds | Screen | `generated_at` | The engine's cycle time. Says nothing about the network between engine and screen |
| `FRAMES` / `DROPPED` | Client counters | Screen | The socket | Dropped frames for this seat only, not global loss |
| `ENGINE` status line | `/v1/health`: `status`, `updated_at`, `assets`, `quotes` | Screen, polled every 2s | Engine's own last cycle | A pass-through with no provenance stamp of its own. It tells you the engine is alive, not that its data is good |
| `MODE READ ONLY` | Constant | Screen | The architecture | True: the engine accepts `GET` only and the desk returns `405` for anything else |
| `UTC` clock | Client clock | Screen | The browser | Local machine time, labelled UTC. Only the served stamps are evidence |

## Sources, as observed

**Rewritten 1 Jan 2027 against the live rebuild, not the 26 December build.** The venue set
changed because reachability from the host changed: the Worker that runs ingestion cannot
reach several venues that answer fine from a laptop. The measurement is public at
`https://shesha-api.dakshp5455.workers.dev/v1/diag`, which prints status, latency and payload
size for every source on every call.

| Venue | `feed_id` | Markets | Quote ccy | Timestamp behaviour | What it cannot tell you |
|---|---|---|---|---|---|
| Gate | `gate.perp` | perp | USDT | publishes its own `ts` | open interest is published in contracts and the multiplier is not in the ticker, so open interest is **not** shown for Gate |
| MEXC | `mexc.perp` | perp | USDT | publishes `timestamp` | funding and open interest are whatever the ticker carries, not re-polled per instrument |
| HTX | `htx.perp` | perp | USDT | publishes `trade_time` | no open interest in this feed |
| Gate | `gate.spot` | spot | USDT | engine receipt time only | this is the leg that makes basis same-currency |
| Kraken | `kraken.spot` | spot | USD | no venue timestamp in this feed | USD quoted, never mixed into a USDT basis |
| Coinbase | `coinbase.spot` | spot | USD | publishes `time` | per-product calls, so a fixed short list only |
| OKX | `okx.perp` / `okx.spot` | perp, spot | USDT | publishes `ts` | **best effort only**: rate-limits this host (429) most of the time. Its rows go stale and drop out |

Measured from Cloudflare egress on 1 Jan 2027: OKX tickers 200/429 intermittently, OKX candles
429, Bitget 403, Binance 403, Bybit 403, CoinGecko 429, Gate 200, MEXC 200, HTX 200, KuCoin 200
but a 1.5 MB payload, Kraken 200, Coinbase 200, DefiLlama 200.

### Composite, basis and degradation in this build

- A composite is the median of perp legs quoted in **USDT**, needing at least two legs inside
  20 minutes. Each leg's age is shown; the row states `fresh_legs / total_legs`.
- Freshness window: 6.5 minutes, deliberately just over the 5-minute collector tick. A shorter
  window would make a healthy board read degraded between ticks, which teaches the reader to
  ignore the warning. A leg not refreshed for 20 minutes is deleted, not carried.
- Basis is perp USDT against **Gate spot USDT**: one currency, one arithmetic, no conversion.
  A USD spot price is shown separately and labelled, never folded in.
- A row is `degraded` when fewer than two fresh legs exist, or any leg is delayed, or a leg
  publishes no venue timestamp. The reason is printed on the row and summarised once above
  the board.
- A venue that keeps failing goes stale, then drops out of the composite after 15 minutes.
  The board then reads clean on the legs that are actually answering.

## What this document could not trace

These are open questions with an owner, not design decisions:

1. **How the composite is computed.** Weighting, outlier rejection, per-venue staleness
   cutoffs. The engine's `docs/wire.md` is the authority and is not readable from this task.
2. **How often capture runs and what drives the socket.** The observed engine wrote a new
   snapshot roughly every cycle, but the cycle length is the engine's business and is not
   stated in anything the terminal holds.
3. **Whether USDT quotes are converted to USD** before compositing.
4. **Whether `bars_1m` holds venue candles or engine aggregates.** Observed bars carry
   `samples: 1` and a Coinbase receipt stamp, which is consistent with either.
5. **Retention.** How long bars and ticks are kept, and what happens when the store grows.
6. **What a seat tag gates**, beyond the observed `public` tag and the observed `403 seat
   revoked` and socket close `1008`.

## Defects found while writing this document

Reported, not fixed. Each is a case where the screen is traceable but the summary it shows
understates the weakness of the number.

1. **`quality: "composite"` is a kind label sitting where a freshness label is expected.** On
   the strip, a market card shows `COMPOSITE` unless the row is `degraded`. A reader can take
   that as "this price is fine". It is not a freshness claim, and nothing on the card says so.
2. **Two of three inputs to the SOL and XRP composites are `delayed`, and the row still reads
   `composite` with `degraded: false`.** Observed on 1 Jan 2027: SOL/USD and XRP/USD each had
   Coinbase delayed, Kraken delayed, and only OKX real-time. For those two assets the only
   real-time input is a USDT quoted venue. The provenance panel shows this per stamp, and the
   feeds panel shows the worst quality per venue, but the summary card does not.
3. **The composite mixes USD and USDT quoted venues** with no stated conversion. If the engine
   converts, the conversion and its source rate must be documented. If it does not, the
   composite is mixing two units and the dispersion figure inherits the error.
4. **A venue that publishes no timestamp contributes to the composite.** Kraken's rows carry
   `venue_ts: null` and are marked `delayed`, which is honest per row, but there is no
   aggregate statement of how much of a composite rests on timestamp-less input.
5. **The chart is not the composite.** Bars come from one venue per asset (Coinbase in every
   observation), while the strip above them is a composite of three. A reader can compare a
   chart line against a composite price and find a gap that is real but unexplained on screen.
   The chart's own meta does name its source and quality, which is the mitigation.
6. **Two earlier builds are still publicly live** at
   `https://dakshpanchal22.github.io/krypto-shesha/terminal/` and
   `https://dakshpanchal22.github.io/crypto-terminal/`, both reachable on 1 Jan 2027. The
   second shows an EMA / RSI / MACD signal block, which is the retail scaffolding the founder
   ordered removed. Whatever they are, they are not this product, and they contradict it in
   public.

## Appendix: raw evidence

Fetched 1 Jan 2027 from `https://shesha-terminal.onrender.com`.

`/v1/health` at 04:51:17.839868Z:

```json
{"status":"ok","updated_at":"2027-01-01T04:51:17.839868Z","assets":4,"quotes":12}
```

`/v1/market`, BTC/USD row at 04:51:17.793317Z, abridged to the fields that matter:

```json
{"asset":"BTC/USD","price":49111.649999999994,"quality":"composite","degraded":false,
 "dispersion_bps":2.816527748509099,"computed_at":"2027-01-01T04:51:17.793317Z",
 "provenance":[
  {"feed_id":"coinbase.spot","venue":"coinbase","venue_symbol":"BTC-USD",
   "venue_ts":"2027-01-01T04:51:15.857275Z","received_ts":"2027-01-01T04:51:17.793317Z",
   "latency_ms":1693,"quality":"real-time","licence_tag":"public"},
  {"feed_id":"kraken.spot","venue":"kraken","venue_symbol":"XBTUSD",
   "venue_ts":null,"received_ts":"2027-01-01T04:51:17.793317Z",
   "latency_ms":null,"quality":"delayed","licence_tag":"public"},
  {"feed_id":"okx.spot","venue":"okx","venue_symbol":"BTC-USDT",
   "venue_ts":"2027-01-01T04:51:16.962000Z","received_ts":"2027-01-01T04:51:17.793317Z",
   "latency_ms":743,"quality":"real-time","licence_tag":"public"}]}
```

`/v1/market`, per asset, same snapshot:

```
BTC/USD price=49111.65 disp=2.817 composite degraded=false coinbase:BTC-USD(real-time) kraken:XBTUSD(delayed) okx:BTC-USDT(real-time)
ETH/USD price=1588.405 disp=3.147 composite degraded=false coinbase:ETH-USD(real-time) kraken:ETHUSD(delayed) okx:ETH-USDT(real-time)
SOL/USD price=59.855  disp=0.649 composite degraded=false coinbase:SOL-USD(delayed)  kraken:SOLUSD(delayed) okx:SOL-USDT(real-time)
XRP/USD price=0.73947 disp=3.511 composite degraded=false coinbase:XRP-USD(delayed)  kraken:XRPUSD(delayed) okx:XRP-USDT(real-time)
```

`/v1/series?asset=BTC/USD`, newest first, first four bars:

```json
[{"minute":"2027-01-01T04:48","open":49048.95,"high":49048.96,"low":49040.19,"close":49043.56,"samples":1,
  "provenance":{"feed_id":"coinbase.spot","venue_symbol":"BTC-USD","venue_ts":null,
                "received_ts":"2027-01-01T04:51:21.720530Z","quality":"delayed","licence_tag":"public"}},
 {"minute":"2027-01-01T04:47","open":49049.74,"high":49049.74,"low":49040.04,"close":49048.95,"samples":1},
 {"minute":"2027-01-01T04:46","open":49079.96,"high":49079.96,"low":49047.67,"close":49049.73,"samples":1},
 {"minute":"2027-01-01T04:45","open":49087.61,"high":49096.89,"low":49077.89,"close":49079.97,"samples":1}]
```

The series response for BTC/USD was larger than 50 kB, so the store is serving a long window
of one-minute bars rather than a token few. The exact count is not stated here because it was
not measured, only observed to exceed the fetch limit.
