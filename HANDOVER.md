# Handover, 1 January 2027

Krypto Shesha was paused by the owner on 1 Jan 2027 ("leave Krypto Shesha and all"). Nothing was
deleted. This note records exactly where the build stands so the next person does not start from
guesswork.

## What is live right now

| Piece | Where | State |
|---|---|---|
| Terminal | https://dakshpanchal22.github.io/shesha/terminal/ | Up. Renders, phone-usable. Shows NO DATA because the collector is down. |
| API | https://shesha-api.dakshp5455.workers.dev | Up. `/v1/board`, `/v1/health`, `/v1/sym`, `/v1/candles`, `/v1/alerts`, `/v1/coverage`, `/v1/diag` |
| Collector | Worker `shesha-api`, cron every 5 minutes | **Down since 05:45Z on 1 Jan.** Writes fail; the failure is not recorded because the failure row cannot be written either. |
| Storage (live) | Cloudflare D1 `shesha`, uuid b296835c-3203-49e6-9e16-bab309c468cf | Holds 32,007 hourly candles for 20 assets (Oct 9 2026 onward) plus stale quote rows |
| Storage (new) | Neon Postgres project `shesha`, AWS ap-southeast-1, Postgres 18.7 | Schema applied and empty. Credential in the owner's vault as "Neon Postgres (shesha)". |

Repo: https://github.com/dakshpanchal22/shesha. Docs in `docs/` (PRODUCT, ARCHITECTURE, DATA,
ROADMAP, CHANGELOG, README). `docs/DATA.md` is current for the venue set; `docs/ARCHITECTURE.md`
still describes the 26 December Rust gateway and is **wrong** about what runs today.

## What is broken, in the order it matters

1. **The collector is dead and cannot write until 00:00 UTC.** D1's free plan allows 100,000 rows
   written a day; a tick wrote about 5,000, so the day's allowance is spent before noon. Nothing
   collected on D1 today will succeed no matter how small the writes. The fix is Neon, which does
   not meter writes this way.
2. **`docs/ARCHITECTURE.md` describes a system that is not running.** It must be rewritten against
   the Worker + D1 that actually serve.
3. **Venue claims.** Only Gate, MEXC, HTX, Kraken, Coinbase and Gate spot answer from Cloudflare
   egress. OKX returns 429, Bitget and Binance and Bybit return 403. `/v1/diag` prints the measured
   status of every source; anything claiming otherwise is stale.
4. **The conditional-outcomes panel is empty by design.** It needs stored history; the candles to
   compute it are in D1, but the condition and outcome tables do not exist yet.
5. **The terminal's `?api=` override and the boot screen** are both working; the boot screen takes a
   logo with one line (`<img id="boot-logo" src="...">` in `terminal/index.html`).

## The next job, concretely

1. `worker/src/store.js` is written and checked in but **not wired in or deployed**. It implements a
   Neon storage adapter over Neon's HTTP SQL endpoint (`POST https://<host>/sql` with a
   `Neon-Connection-String` header). Point `worker/src/index.js` at it: set the `NEON_URL` Worker
   secret, use `neonStore(env)` for `runIngest`, `/v1/board`, `/v1/health` and `/v1/alerts`, keep D1
   as the fallback branch. Then `/collect` should return rows and the board should render.
2. Verify with a real `/collect` and a browser load at 1440 and 390 before claiming it works.
3. Then the Vercel move the owner asked for last: front end and API as serverless functions against
   Neon, GitHub Pages kept up until the Vercel deployment is verified.

## Credentials and where they live

- GitHub token `shesha deploy`: fine-grained, only `dakshpanchal22/shesha`, contents read/write,
  expires 31 Jan 2027. In the owner's vault.
- Cloudflare token `shesha api deploy`: Workers Scripts edit + D1 edit, expires 1 Apr 2027. In the
  owner's vault.
- Neon: role password in the owner's vault, "Neon Postgres (shesha)".

## Known repo wart

`node_modules` was committed once by an abandoned wrangler install and later removed in local commit
f07aa38, which is **not pushed**: the remote has commits pushed through the GitHub contents API while
git was blocked by that directory. First git task is a fetch and rebase.
