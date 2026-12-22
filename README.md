<p align="center">
  <img src="assets/Bull%20and%20Bear%20Mascot%20Logo.png" width="120" alt="britasahamoe mascot">
</p>

<h1 align="center">britasahamoe</h1>

<p align="center">
  Indonesian stock-market news dashboard with a live IDX price ticker.<br>
  Node.js + Express, two dependencies, no database, no build step.
</p>

<p align="center">
  <b>Live:</b> <a href="https://britasahamoe.my.id/">britasahamoe.my.id</a>
</p>

---

britasahamoe pulls market news from **15 Indonesian financial outlets** (18 RSS feeds), throws away everything that isn't genuinely about the capital market, auto-tags each surviving article with the issuer tickers and IDX-IC sector it mentions, then ranks it by urgency. A live price ticker fed by Yahoo Finance runs above the feed.

It is a reading tool, not a trading system. Nothing here places orders.

## What it does

**News pipeline.** Raw items from all feeds pass through a staged pipeline before they reach the browser: age filtering, keyword validation with word-boundary matching, issuer tagging, section-page rejection, two-layer deduplication, and urgency scoring. Roughly 1,400 raw items collapse to ~300–370 readable ones per refresh.

**Automatic issuer tagging.** A four-letter code in parentheses (`PT Bank Central Asia (BBCA)`) is picked up directly. Articles that only name the company — "Bank Mandiri", "PGN", "Adaro" — are matched against a lookup of **959 IDX issuers** built from official IDX-IC data, plus a curated table of the short aliases journalists actually use. Matches become clickable ticker badges in the UI.

**Categories.** Every article lands in one of four buckets, decided in this order: `Corp Action` (dividends, rights issues, M&A, RUPS, delisting…), `Fundamental` (earnings, margins, valuation ratios…), `Market` (IHSG, index moves, exchange-wide news), and `Saham` as the fallback.

**Urgency score.** `+10` for a hard catalyst, `+5` for mentioning a specific issuer, `-5` for routine noise ("IHSG prediction today", "best stock picks"). The feed is sorted by score, then recency — so a dividend announcement outranks a market wrap-up written an hour later.

**Live prices.** IHSG plus a configurable watchlist, 60-second cache, red/green deltas computed from consecutive daily closes.

**Interface.** Server-rendered state is plain JSON; the frontend is vanilla HTML/CSS/JS with no framework and no bundler. Dark/light theme that follows the OS until you override it, category tabs, dynamically built source chips, free-text search across titles and tickers, ticker-badge filtering, and a "material only" toggle that hides routine coverage.

## Requirements

- **Node.js ≥ 20.12** — declared in `engines`, and genuinely required: `config.js` calls `process.loadEnvFile()` to read `.env` without a dependency. On older Node that function doesn't exist and the `.env` is silently ignored, so the app runs with defaults and no error.
- No other prerequisites. `npm install` pulls Express and `rss-parser`, nothing else.

## Quick start

```bash
git clone https://github.com/moewp/britasahamoe.git
cd britasahamoe
npm install
npm start
```

Open <http://localhost:3000>. The first load blocks for a few seconds while all 18 feeds are fetched; after that the disk cache makes restarts instant.

Development mode with auto-restart on file changes:

```bash
npm run dev
```

## Configuration

Everything is optional. Copy `.env.example` to `.env` and uncomment what you need — `config.js` loads it automatically.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port. |
| `WATCHLIST_JSON` | 9 tickers in `config.js` | Ticker bar contents, as a JSON array of `{label, yfSymbol}`. Jakarta listings use the `.JK` suffix; IHSG is `^JKSE`. |
| `NEWS_MAX_AGE_HOURS` | `72` | Articles older than this are discarded on refresh *and* on cache load. |
| `NEWS_MAX_FUTURE_MINUTES` | `60` | Tolerance for articles dated in the future. Publisher clocks drift; anything further out is treated as a broken date. |
| `CACHE_DIR` | `./.cache` | Where JSON cache files are written. Set to `/tmp` on read-only or serverless hosts. |
| `REFRESH_TOKEN` | *(empty)* | Shared secret enabling forced refresh. Empty means manual refresh is disabled entirely. |

Default watchlist: `IHSG`, `BBCA`, `BBRI`, `BMRI`, `TLKM`, `ASII`, `ADRO`, `GOTO`, `UNVR`.

## API

### `GET /health`

```json
{ "status": "ok" }
```

### `GET /api/news`

```json
{ "count": 363, "cached": true, "stale": false, "fetchedAt": 1797909039186, "items": [ ... ] }
```

Each item carries `title`, `summary`, `url`, `source`, `category`, `publishedAt`, plus the tagging output: `tickers[]`, `sector`, `score`, `isMaterial`. A real one:

```json
{
  "title": "Emiten Haji Isam (PACK) Rights Issue, Dana Buat Akusisi dan Bayar Utang",
  "summary": "PT Abadi Nusantara Hijau Investama (PACK) rencanakan rights issue hingga Rp8,18 triliun untuk akuisisi dan bayar utang.",
  "url": "https://www.cnbcindonesia.com/market/20261222094754-17-796236/emiten-haji-isam--pack--rights-issue-dana-buat-akusisi-bayar-utang",
  "source": "CNBC Indonesia",
  "category": "Corp Action",
  "publishedAt": "2026-12-22T03:05:01.000Z",
  "tickers": ["PACK"],
  "sector": "Basic Materials",
  "score": 15,
  "isMaterial": true
}
```

`score: 15` is `+10` for the rights-issue catalyst and `+5` for naming PACK. `cached: true` means it was served from memory; `stale: true` means the data is past its TTL and a background refresh is already running. News TTL is **10 minutes**.

### `GET /api/quotes`

```json
{ "quotes": [ { "symbol": "IHSG", "yfSymbol": "^JKSE", "name": "IDX COMPOSITE", "price": 5166.494, "currency": "IDR", "prevClose": 5191.83203125, "change": -25.338031250000313, "changePct": -0.4880364213920815 } ], "cached": true, "stale": false, "fetchedAt": 1797909039187, "error": null }
```

The field is **`quotes`**, not `items`. A ticker that fails to fetch still appears, with `price: null` and `error: true`, so the bar keeps its shape instead of collapsing. `change` and `changePct` are raw floats — format them in the client.

### `GET /api/health/feeds`

Per-feed diagnostics: `ok` / `failed` / `unchecked` counts, how many items each feed returned, response time, and the error message for anything dead. This is the endpoint to hit when the feed looks thin.

### `POST /api/news/refresh`

Forces a full refresh of all feeds and returns `{ ok, count, ok_feeds, failed_feeds }`. Used for deploy warmup and cron.

### Forced refresh is guarded

Every path that triggers an outbound fetch — `POST /api/news/refresh`, `GET /api/news?refresh=1`, `GET /api/quotes?refresh=1` — requires the token. Without one, they are refused:

| Route | No token configured | Wrong token | Correct token |
|---|---|---|---|
| `GET /api/news` (no query) | 200 | 200 | 200 |
| `GET /api/news?refresh=1` | 403 | 403 | 200 |
| `GET /api/quotes?refresh=1` | 403 | 403 | 200 |
| `POST /api/news/refresh` | 503 | 401 | 200 |

The check closes on failure by design. A public deployment with no `REFRESH_TOKEN` cannot be used by anyone to hammer 18 feeds and a price API until the *server's* egress IP gets blocked upstream. Normal reads are untouched — they still serve cache and revalidate in the background.

Generate a token and pass it as a bearer header:

```bash
REFRESH_TOKEN=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")

curl -X POST http://localhost:3000/api/news/refresh \
  -H "Authorization: Bearer $REFRESH_TOKEN"
```

`X-Refresh-Token: <token>` works as an alternative for cron jobs that don't speak Authorization headers. Comparison is constant-time (`crypto.timingSafeEqual`).

## How the news pipeline works

`newsService.refreshNews()` runs these stages in order. Each one exists because something downstream broke without it.

**1. Fetch.** All 18 feeds in parallel via `Promise.allSettled` with a 15-second per-feed timeout and a browser User-Agent (several publishers reject the default `rss-parser` UA). A dead feed is logged and skipped — it never takes the refresh down. If *every* feed returns empty, the existing cache is kept rather than overwritten with nothing.

**2. Age filter.** Drop unparseable dates, anything older than `NEWS_MAX_AGE_HOURS`, and anything dated more than `NEWS_MAX_FUTURE_MINUTES` ahead. This runs before enrichment because some feeds ship deep backlogs: CNBC's rubric feeds carry articles weeks old, and the Google News trick can return topic-index pages dated years back. Without this stage a 2017 article gets re-persisted to disk on every single refresh.

**3. Keyword validation.** `newsFilter.evaluateStockArticle()` applies a large include list (index names, corporate actions, trading mechanics, ratios) and an exclude list (football, celebrity, recipes, crime, weather, phone reviews, job listings) — all compiled as `\b`-anchored case-insensitive regexes. The anchors matter: a plain `includes()` check matches `per` inside `perusahaan` and `ara` inside `paradigma`, which floods the feed with false positives. An article passes if it hits an include term, contains a parenthesised four-letter code, or matches a known issuer name, and hits no exclude term.

**4. Issuer and sector tagging.** In the same pass, tickers are collected from `(BBCA)`-style parentheticals and from issuer-name matches against the 959-entry lookup. Sector comes from the IDX-IC classification, with `newsIssuers.CURATED_ALIASES` overriding it — the official CSV is not always current for issuers that changed sector, and it never contains the colloquial names ("bca", "pgn") that headlines actually use.

**5. Section-page rejection.** Google News returns rubric index pages alongside real articles. Those are dropped only when *all three* hold: no ticker detected, score at or below zero, and the title matches the rubric-page pattern. Requiring all three prevents a genuine article that opens with a section name from being discarded.

**6. Two-layer dedup.** First by normalised URL — `utm_*`, `page` and `ref` parameters and the fragment are stripped so the same article shared with tracking tags collapses. Then by title similarity: tokenise into words longer than two characters, compute Jaccard overlap, and treat ≥ 0.62 as a duplicate. The same dividend story syndicated across five outlets appears once.

**7. Rank and persist.** Sort by score descending, then publication time descending. Write to memory and to `.cache/news.json`.

Caching is stale-while-revalidate at every layer: fresh cache is returned directly, expired cache is returned *immediately* while a background refresh runs, and an empty cache is the only case that makes a request wait. On boot, both news and quotes hydrate from disk before the first request arrives, so a restart never shows an empty page.

## How prices work

IDX's own endpoints return 403 to non-browser clients, so `quotesService.js` uses Yahoo Finance's chart API:

```
https://query1.finance.yahoo.com/v8/finance/chart/BBCA.JK?interval=1d&range=5d
```

IHSG is `^JKSE`; Jakarta listings take a `.JK` suffix. The response gives the current price plus a daily close array, and the percentage change is computed from the last two non-null closes. Tickers are fetched in chunks of four with an 8-second timeout each, cached for 60 seconds. If every ticker fails, the previous cache is preserved instead of being replaced with nulls.

## Project structure

```
server.js              Express app: static serving, 5 API routes, refresh guard
config.js              .env loading, watchlist, 18 feed URLs, cache TTLs, age limits
newsService.js         Feed fetch, age filter, dedup, categorisation, cache
newsFilter.js          evaluateStockArticle(), looksLikeSectionPage(), keyword tables
newsIssuers.js         Issuer lookup: generated 959-emiten map + curated aliases
idx-tickers.js         AUTO-GENERATED issuer map — do not edit by hand
quotesService.js       Yahoo Finance chart API, price cache
cacheStore.js          readCache() / writeCache(), synchronous JSON on disk
tools/generate-idx.js  Rebuilds idx-tickers.js from the bundled IDX-IC CSV
public/                index.html + app.js + style.css (vanilla, no build step)
assets/                Logo and UI icons — the only folder served over HTTP
data/                  IDX-IC source CSVs — build input, deliberately not served
documentation/         Indonesian-language working notes (catatan-penting.md)
```

## Data sources

**Feeds.** Nine direct RSS endpoints (CNBC Indonesia ×3, Kontan ×2, Detik Finance, CNN Indonesia, Antara, Liputan6) plus nine Google News RSS queries for outlets without a working official feed — Bisnis.com, Katadata, EmitenNews, IDX Channel, Bloomberg Technoz, Kompas Money, Investor.id, InvestorTrust, TradingView. The full list with URLs is in `config.js`.

**Issuers.** `data/IDX-IC-14Des2026.csv` — official IDX-IC sector classification, 960 rows. `data/Daftar Saham - 20261214.csv` is the accompanying listing sheet. Both live outside `assets/` so they aren't reachable over HTTP; only the generator reads them.

**Prices.** Yahoo Finance chart API.

## Regenerating the issuer map

`idx-tickers.js` is generated, not written. To refresh it after a new IDX-IC release:

```bash
# 1. Download the latest "Daftar Saham per Sektor" from idx.co.id
#    (Data Pasar → Daftar Saham per Sektor) and drop the CSV in data/
# 2. Point tools/generate-idx.js at it (SRC constant, line 21)
# 3. Regenerate
node tools/generate-idx.js
```

The script parses the CSV itself — RFC 4180 quoting included, because the `Subsektor` and `Index` columns contain commas and a naive `split(',')` shifts every following column. It prints how many issuers were kept, which codes were dropped, and the per-sector distribution. Codes are validated as exactly four lowercase letters; five-letter artefacts like `GOTOM` are discarded since they can never match a headline. The output is sorted by key so regenerating produces a readable diff.

Curated aliases live in `newsIssuers.js` and are never overwritten by regeneration.

## Deployment

Live at **<https://britasahamoe.my.id>** — Railway, one Node service, no build step. Verified from the outside: `/health` answers `200` in ~0.3 s, all 18 feeds report `ok`, and the cache holds ~366 articles.

| Setting | Value | Why |
|---|---|---|
| Build | auto-detected, `npm ci` | nothing to compile |
| Start | `npm start` | same as `node server.js` |
| Healthcheck path | `/health` | static 200 before any feed is touched — never `/api/news`, that waits on 18 feeds and fails the check |
| Port | injected `PORT` | `server.js` reads `process.env.PORT`, so no port setting to configure |
| `CACHE_DIR` | `/data` (mounted volume) or `/tmp` | anything writable outside the repo; ephemeral storage loses the cache on every redeploy |
| `REFRESH_TOKEN` | 32-byte hex | without it `POST /api/news/refresh` answers 503 and nothing can force a fetch |
| `WATCHLIST_JSON` | optional | the live instance runs the 9-ticker default from `config.js` |

On a builder that resolves the Node version from `package.json`, pin it explicitly (`RAILPACK_NODE_VERSION=22` on Railway) — `engines` here is a range, `>=20.12 <27`, and a builder is not obliged to resolve a range.

Then warm the cache once after the process is up:

```bash
curl -X POST https://britasahamoe.my.id/api/news/refresh -H "Authorization: Bearer $REFRESH_TOKEN"
```

Hosts that stop idle containers add a cold start to the first request after a quiet period; a mounted volume means that request still renders from the previous cache instead of an empty page.

## Known limitations

- **No database.** Cache lives in memory plus JSON files in `CACHE_DIR`. On serverless hosts every cold start discards it and pays the full fetch again; a persistent disk or a single always-on instance is the intended deployment.
- **Yahoo Finance is an unofficial endpoint.** It works today, it has no contract, and it will break eventually. When it does, quotes go null while news keeps working.
- **Nine of the feeds are Google News queries.** They're a workaround for outlets without a usable official RSS, and they're the ones that occasionally return rubric index pages — which is exactly why stage 5 exists.
- **The filter is heuristic.** Keyword lists beat a classifier here for size and speed, but they will occasionally miss a relevant article or let an irrelevant one through. Tuning happens in `newsFilter.js`, not in code.
- **Indonesian market hours only.** There is no session awareness: prices outside trading hours are the last close, presented as current.

## Credits

Price data from [Yahoo Finance](https://finance.yahoo.com/). Issuer classification from [IDX](https://www.idx.co.id/). Interface inspired by [newsaggregate.vercel.app](https://newsaggregate.vercel.app/). Reference implementations that informed the scraping and IDX data handling:

- [oktorio/indo_news_scraper](https://github.com/oktorio/indo_news_scraper) — Indonesian news scraping
- [arbyazra123/auto-news](https://github.com/arbyazra123/auto-news) — automated news processing
- [Rachdyan/ktbknidx](https://github.com/Rachdyan/ktbknidx) — IDX stock data
- [vnurhaqiqi/scraping-cnbcindonesia-api](https://github.com/vnurhaqiqi/scraping-cnbcindonesia-api) — CNBC Indonesia scraping
- [nichsedge/idx-bei](https://github.com/nichsedge/idx-bei) — IDX index and ticker data
- [emilkowalski/sonner](https://github.com/emilkowalski/sonner) — toast notifications

## Disclaimer

Educational tooling, not investment advice. Article copyright belongs to the respective publishers; britasahamoe displays title, short excerpt, and a link back to the source — it does not republish article bodies.
