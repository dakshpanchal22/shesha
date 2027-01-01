# ARCHITECTURE.md

How the layers of Krypto Shesha talk to each other, where each one's boundary is, and what
each one is forbidden to do.

**Verified against:** `shesha-terminal` commit `358acc1` (26 Dec 2026), the live deployment
at `https://shesha-terminal.onrender.com` read on 1 Jan 2027 10:21 IST, and the engine
repository only as it is described from outside (see "What this document could not check").

**The rule for this document:** it is written from code. Where this page and the code
disagree, the code is right and the disagreement is a defect.

---

## The shape

```
   venues                     engine process                    browser
   ------                     --------------                    -------

  Coinbase  ─┐
  Kraken    ─┼─▶  capture  ──▶  SQLite store  ──▶  serve  ──▶  seat gateway  ──▶  desk server  ──▶  screen
  OKX       ─┘      (Rust)      bars_1m, ticks,    (GET only)    (bearer token,     (Node, holds        (TypeScript,
                                seats, refusals    :8090         entitlement        seat token,         no framework)
                                                                 filter, WS)        static + proxy)
                                                                 :8091              :4173
```

Five hops, four boundaries. Each boundary has exactly one job, and the rule that keeps the
architecture honest is that a job which belongs to one boundary is never done at another.

| Layer | Process | Job | Forbidden |
|---|---|---|---|
| Venue | external | publish prices | n/a |
| Capture and store | `shesha-engine capture` (Rust) | pull venue data, write bars and ticks to SQLite | deciding what a customer may see |
| Read API | `shesha-engine serve`, `:8090` | answer `GET /v1/*` from the store with provenance attached | mutating anything, binding to a public interface |
| Seat gateway | `shesha-engine gateway`, `:8091` | authenticate the seat, filter rows the seat is not entitled to, rate limit, push frames over WebSocket | computing a price |
| Desk server | `server/desk.ts`, `:4173` | serve the built screen, inject the seat token, proxy `GET /v1/*` and the socket upgrade | parsing a price, filtering a row, caching a response |
| Screen | `src/`, TypeScript | render served rows, derive nothing but spread and age | holding a credential, computing a price, hiding a failure |

The desk server's own header states its contract and is the authority for it: it "never
parses a price, never filters a row, and never caches a response: entitlement and provenance
are the engine's business, not this process's" (`server/desk.ts`, opening comment).

## The trust boundary, and why the desk server exists at all

The seat token is a bearer credential. The engine's own documentation says it belongs in a
server side secret store, never in a browser or an app bundle, and a browser cannot set an
`Authorization` header on a WebSocket handshake anyway (`README.md`, "Why there is a desk
server at all").

So the token lives in the desk process, read from `SHESHA_SEAT_FILE` or `SHESHA_SEAT_TOKEN`,
and never reaches the browser. The desk adds the header on both paths: `proxyHttp` for
snapshots and `proxyUpgrade` for the socket (`server/desk.ts`).

The consequence is recorded rather than hidden: **the desk's URL is sensitive**, because
anyone who has it is proxied through the seat. `docs/remote-access.md` works through that
trade and states what changes the day a licensed feed lands (a gate in front of the desk
before the licence tag ships, not after).

## The wire contract

The engine repository's `docs/wire.md` is the authority on field names, units and error
bodies. The terminal's `README.md` says so explicitly: "Where this code and that page
disagree, this code is wrong."

The terminal's copy of the contract as types is `src/engine/types.ts`:

- `Provenance`: `feed_id` (`<venue>.<contract>`, e.g. `okx.spot`, the unit a licence attaches
  to), `licence_tag` (`public`, `professional`, `institutional`), `venue`, `venue_symbol`,
  `venue_ts` (nullable: null only when the venue publishes none), `received_ts`, `latency_ms`
  (nullable), `quality`.
- `Quality`: exactly three values, `real-time`, `delayed`, `composite`.
- Row kinds: `market` (composite), `tape` (one venue quote), `series` (one bar).
- Envelopes: `Snapshot` (HTTP, JSON) carries `generated_at` and `rows`; `Frame` (WebSocket,
  MessagePack) carries the same plus `lagged`.

Two transports, one set of rows. HTTP snapshots are JSON; the socket is MessagePack decoded
with `@msgpack/msgpack` (`src/engine/client.ts`). Endpoints in use:
`/v1/market`, `/v1/tape?limit=20`, `/v1/series?asset=<id>`, `/v1/health`.

Asset identifiers come in two forms and are not interchangeable: the URL form `BTC-USD`
survives a path or hash, and the machine form `BTC/USD` is what the API takes and what every
served row carries. Conversion is by lookup against ids the engine actually served, never by
blind substitution (`src/main.ts`, `toMachineAssetId`). This was a real defect once: the
contract page rendered an array it had never asked for, which is why `scripts/routes.mjs`
exists and walks every route.

## Freshness: three separate clocks, never merged

The single most important architectural decision on the screen is that freshness is never
inferred from the act of rendering.

1. **`generated_at`** is the engine's snapshot time. Snapshot age is measured against it,
   so the screen can only ever be as fresh as the engine says it is (`src/main.ts`,
   `snapshotAgeMs`, and the header comment at the top of the file). The stalest of the two
   feeds wins, because that is the age that bounds what is on screen.
2. **`venue_ts`** is the venue's own clock, shown raw. Latency is `received_ts - venue_ts`
   and is displayed unadjusted, including when it is negative because the venue clock runs
   ahead (`src/ui/format.ts`, `latency`).
3. **`lagged`** is the gateway telling this seat that it dropped frames because the seat was
   not reading fast enough. The screen raises a banner, states the count, keeps the newest
   state, and replays no backlog. The banner clears only on a frame with `lagged: 0`
   (`src/main.ts`, `paintStatus`).

## Failure semantics

Every state is named and visible. This table is the contract between the layers and the
operator.

| Condition | Detected by | Shown as | Behaviour |
|---|---|---|---|
| Socket connecting | client state `connecting` | `CONNECTING` | no fake data, boot splash says what it is waiting for |
| Socket live, snapshot fresh | both feeds `live`, age under 5s | `LIVE` | normal |
| Frames dropped for this seat | `frame.lagged > 0` | `BEHIND` plus a banner with the count | newest state only, no replay, clears at `lagged: 0` |
| Snapshot older than 5s | `age(generated_at)` | `STALE` | values stay, labelled by age |
| Seat revoked or unknown | socket close code `1008` | `SEAT REFUSED` | the client stops; it does not reconnect in a loop (`src/engine/client.ts`) |
| Engine not answering | `/v1/health` fetch fails | `ENGINE DOWN` | desk still renders and says so |
| Engine answered with an error | `EngineError` | `ENGINE ERROR` plus the reason | `rate limited, retry in <n>ms` is parsed from the body |
| History request failed | `fetchSeries` catches | `history fetch failed: <reason>` | distinct from "the store has zero bars" (`src/main.ts`, contract page) |
| Bad path requested | static server | `403` or `404` | nothing outside `dist/` is reachable (`server/desk.ts`, `serveStatic`) |
| Non-`GET` on `/v1/*` | desk server | `405 read only` | the desk never forwards a write |

The distinction between "failed" and "empty" is treated as a correctness requirement, not a
nicety: a failed fetch shown as an empty result is a lie about the market.

## Deployment shapes

Recorded with the measurements that were taken, in `docs/remote-access.md`.

- **A. Loopback plus a Cloudflare Quick Tunnel (chosen for the first link).** Free, no
  account, no card. Publishes the desk on a random `trycloudflare.com` address. The engine
  and the gateway stay on loopback and are not reachable through the tunnel. Limits: the
  machine must stay on, the address changes on every restart, no uptime guarantee.
- **B. One free container on Render, all three processes.** Built and measured: on a cold
  start with an empty data directory, `capture` wrote 350 one-minute bars in about three
  seconds and the read API answered with a live composite. One container rather than three
  services because the engine and gateway bind loopback by design and must share a network
  namespace with the desk. The desk gained exactly one setting for this, `SHESHA_BIND`
  (default `127.0.0.1`, container sets `0.0.0.0`), and already read `$PORT`. This is the
  shape the live deployment runs in.
- **C. A free always-on VM (Oracle Always Free, Google e2-micro).** Would run 24/7 for
  nothing, but both require a card for identity verification, which breaks the founder's
  zero cost rule as stated. Excluded, not forgotten.

Ruled out with reasons: Fly.io (free allowance gone), Cloudflare Containers (paid), static
hosts (cannot run a collector or hold SQLite), Koyeb (requires a card and a hold).

The limit of shape B is stated rather than hidden: a free service spins down after 15
minutes without inbound traffic and cold starts in about a minute. That is always available
with a wake up, not always on. A terminal a person opens is fine with that. A collector that
must run 24/7 is not, and no free card-free host provides it.

## What this document could not check

`dakshpanchal22/shesha-engine` is private and this documentation task has no read access to
it. Everything above about the engine is taken from the terminal's side of the boundary:
the wire contract as typed in `src/engine/types.ts`, the commands the scripts call
(`capture --out --db`, `serve --port`, `seat issue --label --tags --out --db`,
`gateway --port --engine --db`), the store's file name and tables named in
`docs/remote-access.md` and `scripts/container-entrypoint.sh`, and the live responses
observed on 1 Jan 2027.

Not verifiable from here, and therefore not claimed:

- how the composite is computed (weighting, outlier rejection, staleness cutoff per venue);
- how often capture runs, and whether the socket pushes on every venue update or on a cycle;
- whether a USDT quoted venue is converted to USD anywhere before compositing;
- whether `bars_1m` holds venue candles or engine aggregates (the observed bars carry
  `samples: 1` and a `coinbase.spot` stamp with `venue_ts: null`);
- what a seat tag actually gates, beyond the observed `public` tag and the observed `403` and
  `1008` refusals;
- retention and the store's growth plan.

Each of these is an open question with an owner (the engine's builder), not a design choice
made here.

## Gaps in the current architecture

Real gaps, in the order they matter:

1. **No human authentication.** One seat, shared by the URL. Fine for a demo to the founder,
   wrong for a customer.
2. **No entitlement model beyond tags.** The gateway filters rows by seat tag, but there is no
   account, no plan, no metering, no revocation workflow beyond revoking a token.
3. **No alerting path.** Nothing watches a condition and tells a person. Alerts are a layer
   that does not exist yet, not a screen that is missing.
4. **No third party API.** The read API is public in the deployed shape, which is a risk
   rather than a feature while there is no rate plan or key.
5. **No observability.** `/v1/health` is the whole of it: status, `updated_at`, asset and
   quote counts. No metrics, no logs aggregation, no uptime check.
6. **Single process, single machine.** No failover, no queue, no backpressure beyond the
   `lagged` counter.
7. **Only four assets, three venues, spot only.** The architecture supports more, but nothing
   in the system proves it at scale yet.
