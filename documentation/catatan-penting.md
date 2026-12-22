# Catatan Penting — Project britasahamoe (saham-hub)

> Ringkasan hal-hal yang **wajib diketahui** sebelum menyentuh kode ini.
> Terakhir diperbarui: 2026-12-22.

---

## 1. Identitas project

| Item | Nilai |
|---|---|
| Nama paket | `idx-saham-hub` (nama tampil UI: **britasahamoe**) |
| Folder | `d:\m\projectmoe\saham-hub` |
| Tujuan | Portal berita & harga saham Indonesia (IDX), fokus saham |
| Runtime | Node **v26.13.1** di mesin dev; `engines` menuntut **≥ 20.12** (`fetch` native, `process.loadEnvFile`) |
| Framework | Express **4.19.2** + `rss-parser` **3.13.0** |
| Dependency | **Hanya 2** — jangan tambah tanpa alasan kuat |
| Frontend | HTML + CSS + JS vanilla (tanpa build step, tanpa framework) |
| Database | **Tidak ada.** Persistensi = file JSON di `.cache/` |
| Git | Publik — <https://github.com/moewp/britasahamoe>, branch `main` |

### Cara jalan

```powershell
cd d:\m\projectmoe\saham-hub
node server.js          # atau: npm start
npm run dev             # node --watch (auto restart)
```

Default: <http://localhost:3000>

---

## 2. Peta file

| File | Baris | Isi |
|---|---|---|
| `server.js` | 136 | Express app, 5 route API, static serving, guard `REFRESH_TOKEN` |
| `config.js` | 136 | `.env` loader, `WATCHLIST`, `FEEDS` (18), konstanta cache & umur berita |
| `newsService.js` | 402 | Fetch RSS, saring umur, filter, dedup, kategori, cache |
| `newsFilter.js` | 348 | `evaluateStockArticle()`, `looksLikeSectionPage()`, keyword & regex |
| `newsIssuers.js` | 144 | Gabung `idx-tickers.js` (**959 emiten**) + alias kurasi manual |
| `idx-tickers.js` | 5768 | **Auto-generated** dari CSV IDX-IC — jangan edit manual |
| `quotesService.js` | 147 | Yahoo Finance chart API, cache 60 dtk |
| `cacheStore.js` | 60 | `readCache()` / `writeCache()` JSON sinkron |
| `tools/generate-idx.js` | 158 | Regenerasi `idx-tickers.js` dari `data/IDX-IC-*.csv` |
| `public/index.html` | 161 | Struktur UI + info sheet |
| `public/app.js` | 437 | Semua logika UI (vanilla, tanpa modul) |
| `public/style.css` | 739 | Tema light/dark via CSS variable |
| `assets/` | — | Logo + ikon PNG. **Satu-satunya folder yang di-serve HTTP** (`/assets`) |
| `data/` | — | CSV sumber IDX-IC (input build). Sengaja di luar `assets/` agar tidak bisa diunduh |
| `documentation/` | — | Catatan kerja: `catatan-penting.md`, `watchlist-development.md` |
| `tmp/` | — | Scratch lokal — **gitignored**, tidak ada di repo |

---

## 3. API yang tersedia

| Method | Path | Keterangan |
|---|---|---|
| `GET` | `/api/news` | `?refresh=1` untuk paksa fetch. Response: `{ count, cached, stale, fetchedAt, items }` |
| `GET` | `/api/quotes` | `?refresh=1`. Response: **`{ quotes: [...] }`** — field-nya `quotes`, **bukan `items`** |
| `GET` | `/api/health/feeds` | `{ total, ok, failed, unchecked, cachedItems, feeds[] }` |
| `POST` | `/api/news/refresh` | `{ ok, count, ok_feeds, failed_feeds }` |
| `GET` | `/health` | `{ status: 'ok' }` |

Tidak ada `express.json()` di `server.js` — semua route saat ini tanpa body.
**Kalau nanti menambah `POST` dengan body JSON, middleware itu wajib ditambah.**

Hanya dua folder yang di-serve ke HTTP: `public/` di `/` dan `assets/` di
`/assets`. `data/`, `.cache/`, `documentation/`, dan semua `.js` di root
**tidak bisa diakses** — diverifikasi 2026-12-22: `/data/IDX-IC-14Des2026.csv`,
`/.cache/news.json`, `/config.js` semuanya 404. Karena itu CSV sumber IDX-IC
disimpan di `data/`, bukan `assets/`.

---

## 4. Pipeline berita (urutan pasti)

```
18 feed RSS (15 media)
  └─ Promise.allSettled + timeout 15 dtk per feed  (feed mati ≠ crash)
      └─ stripSourceSuffix()      buang " - Bisnis.com" di akhir judul
          └─ LAPIS 1: saring umur   buang >72 jam, tanggal masa depan, tanggal invalid
              └─ evaluateStockArticle()   tickers + sector + score + isMaterial
                  └─ filter isValidStockNews (include ∩ !exclude)
                      └─ detectCategory()   → Corp Action / Fundamental / Market / Saham
                          └─ LAPIS 2: buang halaman rubrik
                              └─ dedup: URL dulu, lalu Jaccard judul ≥ 0,62
                                  └─ sort: score DESC, lalu publishedAt DESC
                                      └─ cache memori + .cache/news.json
```

**Penting:** `LAPIS 1` jalan **sebelum** enrich, `LAPIS 2` jalan **setelah**
enrich (karena butuh `tickers` dan `score`). Urutan ini jangan dibalik.

---

## 5. Aturan skor & kategori

```js
score += 10   // MATERIAL_KEYWORDS kena (dividen, akuisisi, suspensi, RUPS, laba…)
score += 5    // ada minimal 1 ticker terdeteksi
score -= 5    // NOISE_KEYWORDS kena (prediksi IHSG, rekomendasi saham hari ini…)
```

`isMaterial` = **boolean** (ada kata material), bukan hasil `score >= 10`.
Artikel skor 5 (ticker tanpa kata material) tetap bisa sangat relevan.

Kategori ditentukan **berurutan** di `detectCategory()`:
`Corp Action` → `Fundamental` → `Market` → `Saham` (default terakhir).
`isMaterial` hanya penanda badge, **bukan** penentu kategori — supaya berita
"laba bersih" masuk Fundamental, bukan Corp Action.

---

## 6. Dua sumber kebenaran yang rawan (hati-hati)

1. **`POPULAR_TICKERS` di `newsFilter.js`** vs **`ISSUERS` di `newsIssuers.js`**.
   Keduanya daftar ticker terpisah. Menambah emiten di satu tempat **tidak**
   otomatis masuk yang lain.
2. **`WATCHLIST` di `config.js`** (9 emiten hard-coded) vs `ISSUERS` (959 emiten
   dari IDX-IC + alias kurasi).
   Emiten yang ada di watchlist tapi tidak ada di `ISSUERS` **tidak akan pernah
   ter-tag** di berita — jadi tidak muncul saat filter ticker dipakai.

---

## 7. Batas umur berita (Fase 3.1) — jangan dihapus

Sebelum fase ini, cache berisi artikel dari **31 Mei 2017 (~9,5 tahun)**.
Penyebabnya **bukan** desain feed, tapi kontaminasi **halaman rubrik/indeks
topik** yang dikirim Google News RSS seolah-olah artikel, ditambah feed CNBC
`mymoney` yang menyodorkan backlog berminggu-minggu. `getNews()` dulu
**tanpa batas umur sama sekali**.

Sekarang ada 3 lapis:

| Lapis | Lokasi | Fungsi |
|---|---|---|
| 1 | `config.js` | `NEWS_MAX_AGE_MS` (72 jam), `NEWS_MAX_FUTURE_MS` (60 mnt) |
| 2 | `newsService.js` → `isFreshEnough()` | saat load cache disk, saat refresh, dan `freshOnly()` saat serve |
| 3 | `newsFilter.js` → `looksLikeSectionPage()` | buang judul berpola "Berita ... Terkini" dengan enumerasi topik |

`looksLikeSectionPage()` **selalu** dipakai bersama pengaman:
`tickers.length === 0 && score <= 0 && looksLikeSectionPage(title)`.
Jangan dipanggil sendirian — bisa membuang berita asli.

**Konsekuensi yang harus disadari:** pencarian UI hanya mencakup
**maksimal 3 hari terakhir**. Tidak ada arsip historis. Kalau user ingin
"berita 3 bulan lalu", perlu lapisan arsip terpisah (belum ada).

Hasil verifikasi terakhir (2026-12-22, refresh paksa lewat
`POST /api/news/refresh`): **17/18 feed OK** — Detik Finance timeout 15 dtk,
feed lain tetap diproses — 350 artikel tersaji, umur artikel **0,1–71,7 jam**,
**0 artikel > 72 jam**, 0 tanggal invalid, 0 halaman rubrik tersisa.

---

## 8. Konfigurasi environment

Semua opsional — tanpa `.env` project tetap jalan dengan default.

| Env | Default | Efek |
|---|---|---|
| `PORT` | `3000` | Port HTTP |
| `CACHE_DIR` | `./.cache` | Lokasi cache JSON |
| `WATCHLIST_JSON` | — | Override daftar watchlist (JSON array `{label, yfSymbol}`) |
| `NEWS_MAX_AGE_HOURS` | `72` | Batas umur artikel; nilai invalid → fallback 72 |
| `NEWS_MAX_FUTURE_MINUTES` | `60` | Toleransi tanggal masa depan |

`.env` **jangan pernah di-commit** — sudah masuk `.gitignore` bersama `.cache/`
dan `tmp/`. Repo ini publik: token yang terlanjur ter-push harus dianggap bocor
dan langsung diganti.

### Deploy ke Render (web service)

| Setting | Nilai | Kenapa |
|---|---|---|
| Build Command | `npm install` | tidak ada build step lain |
| Start Command | `npm start` | sama dengan `node server.js` |
| Health Check Path | `/health` | statis, balas 200 sebelum feed mana pun di-fetch — jangan pakai `/api/news`, itu menunggu 18 feed |
| Port | otomatis dari `PORT` | Render menyuntik `PORT` (default 10000), kode baca `process.env.PORT` |
| Node | dari `engines`, `>=20.12 <27` | rentang **wajib** berbatas atas; `>=20.12` saja membuat Render mengambil versi terbaru dan naik sendiri tiap major |
| `CACHE_DIR` | `/tmp` (atau disk persisten) | filesystem Render ephemeral: redeploy/restart = cache hilang |
| `REFRESH_TOKEN` | hex 32 byte | tanpa ini `POST /api/news/refresh` balas **503** dan tidak ada yang bisa memicu fetch |

`NODE_ENV=production` boleh di-set tapi **tidak dibaca kode ini** — Express tanpa
view/template, jadi efeknya nol. Yang benar-benar berpengaruh hanya tabel di atas.

### Deploy live: Railway — britasahamoe.my.id

Terverifikasi dari luar pada 2026-12-22 09:15 UTC:

| Fakta | Nilai | Cara cek |
|---|---|---|
| Domain | `https://britasahamoe.my.id` | `curl -I https://britasahamoe.my.id/health` |
| Platform | Railway, edge `sin1` | header `Server: railway-hikari`, `x-railway-edge: sin1` |
| `/health` | `200` dalam ~0,30 dtk | `curl -w '%{http_code} %{time_total}'` |
| `/api/health/feeds` | **18 ok / 0 failed** | `total:18, ok:18, failed:0` |
| `/api/news` | 366 artikel | `count:366` |
| `/api/quotes` | 9 ticker = daftar default | `WATCHLIST_JSON` di host **belum** di-set |
| Judul UI | `britasahamoe — Berita & Harga Saham` | `curl https://britasahamoe.my.id/` |

Setting yang harus ada di dashboard (tidak satu pun berasal dari repo):

| Setting | Nilai | Catatan |
|---|---|---|
| Builder | Railpack, auto-detect | `package.json` di root → `npm ci` → `npm start` |
| Healthcheck Path | `/health` | statis; `/api/news` menunggu 18 feed → healthcheck gagal |
| Port | `PORT` suntikan Railway | `server.js:7`, tidak ada field port yang perlu diisi |
| `RAILPACK_NODE_VERSION` | `22` | `engines` berupa rentang `>=20.12 <27`; parser builder belum tentu resolve rentang |
| `CACHE_DIR` | `/data` (volume) atau `/tmp` | `/tmp` = cache hilang tiap redeploy, request pertama bayar fetch 18 feed lagi |
| `REFRESH_TOKEN` | hex 32 byte | tanpa ini `POST /api/news/refresh` balas 503 |
| `WATCHLIST_JSON` | opsional | tempel JSON **tanpa** kutip tunggal; kutip bikin `JSON.parse` gagal dan server diam-diam balik ke 9 ticker default |

Kalau masih Free plan: container **tidur setelah 5–10 menit tanpa outbound
traffic** dan bangun saat ada request berikutnya; custom domain hanya masa trial;
batas 1 project / 3 service / 1 vCPU / 0,5 GB RAM / 0,5 GB volume, kredit $5 per
bulan. Volume terpasang juga membuat redeploy punya jeda singkat — Railway tidak
mengizinkan dua deployment me-mount volume yang sama.

Linux case-sensitive: seluruh path di repo sudah huruf kecil (`public/`,
`assets/`, `data/`, `newsService.js`, `quotesService.js`), diverifikasi lewat
`git ls-files` pada 2026-12-22 — tidak ada nama yang cuma beda kapitalisasi.

---

## 9. Cache disk

`.cache/news.json` (~210 KB untuk ~350 artikel) dan `.cache/quotes.json` (~0,7 KB),
format `{ savedAt, data }`. Ditulis **sinkron** setiap refresh berhasil.

- Cache berita dipangkas `isFreshEnough()` saat server start → entri basi
  tidak "hidup kembali" tiap restart.
- **Stale-while-revalidate:** data lama langsung tampil, refresh jalan di
  belakang (`stale: true` di response).
- Semua error I/O diabaikan sengaja — gagal disk tidak boleh menggagalkan API.
- `.cache/` **tidak** di-serve ke publik (di luar `public/`). Aman.

---

## 10. Frontend — hal yang gampang bikin bug

- **`state` object tunggal** di `public/app.js` baris 2:
  `{ news, quotes, cat, src, q, ticker, materialOnly, sortNewestFirst, theme }`.
  Menambah filter baru = tambah field di sini + logika di `filteredNews()`.
- **`filteredNews()`** (baris 140) adalah satu-satunya tempat filter. Jangan
  saring di `renderNews()`.
- **`esc()` wajib** untuk semua teks dari API (judul berita bisa berisi `<`).
- **Delegasi event** dipakai di `#feed` — badge ticker pakai `data-ticker`,
  panel filter pakai `#clearTicker`. Karena render ulang, jangan pasang
  listener langsung ke elemen hasil render.
- Polling: quotes **60 dtk**, berita **5 menit** (`setInterval` di akhir file).
- Tema disimpan di `localStorage['theme']`; atribut `data-theme` di `<html>`.
- CSS pakai variabel (`--bg`, `--card`, `--text`, `--muted`, `--border`,
  `--up`, `--down`). **Jangan hardcode warna** — tema gelap akan rusak.
- Chip sumber (`#sourceTabs`) dirender dinamis oleh `renderSources()` dari data
  berita, bukan hardcoded di HTML.

---

## 11. Quotes (Yahoo Finance)

- IDX langsung **403** (anti-bot) → pakai endpoint chart:
  `https://query1.finance.yahoo.com/v8/finance/chart/<symbol>?interval=1d&range=5d`
- IHSG = `^JKSE`, emiten = `BBCA.JK`. `label` dipakai supaya UI menampilkan
  `IHSG`, bukan `^JKSE`.
- `changePct` dihitung dari 2 close harian terakhir, **bukan** dari
  `previousClose` di metadata.
- User-Agent browser wajib dikirim; timeout 8 dtk per simbol.
- Gagal 1 simbol tidak menggagalkan yang lain: tiap ticker di dalam chunk
  `Promise.all` punya `try/catch` sendiri dan diganti placeholder
  `{ price: null, error: true }`, jadi UI tetap tahu ticker itu ada.
- Kalau **semua** simbol gagal, cache lama dipertahankan — bukan ditimpa null.
- Simbol dari watchlist **tidak divalidasi** — simbol salah akan gagal
  diam-diam untuk entri itu saja.

---

## 12. Jebakan yang sudah pernah kena (jangan diulang)

| Kejadian | Pelajaran |
|---|---|
| Dua definisi `looksLikeSectionPage()` di file yang sama — yang kedua menang, perilaku tidak sesuai | Setelah edit besar, cek duplikasi nama fungsi |
| Test HTTP gagal karena membaca `items` dari `/api/quotes` | Quotes memakai field **`quotes`** |
| Console PowerShell menampilkan `â€“` pada en-dash | Itu **artefak encoding terminal**, bukan kerusakan file. Verifikasi byte UTF-8 lewat Node sebelum "memperbaiki" |
| Perintah gagal saat file di-lock proses node lama | Matikan node dulu (`Get-Process node` lalu `Stop-Process`) |
| `Start-Process -Environment` tidak ada di PowerShell 5.1 | Set `$env:PORT` langsung, atau spawn server dari Node |

---

## 13. Konvensi menulis kode di project ini

- Komentar & pesan log **Bahasa Indonesia**, singkat, menjelaskan **kenapa**
  (bukan sekadar mengulang apa yang kode lakukan).
- Gaya: `const`, arrow function untuk callback, `function` untuk top-level,
  early-return, tanpa gaya berhias.
- `try/catch` **best-effort** — jangan pernah crash karena 1 feed / 1 simbol.
- Jangan tambah dependency baru. Sudah 2, cukup.
- Tidak ada TypeScript, tidak ada test runner. Validasi = `node --check`
  + uji manual lewat HTTP.
- File sementara untuk debugging: prefix `_` (mis. `_t.js`) lalu **hapus**
  setelah selesai. Jangan tinggalkan sampah di root.

---

## 14. Status fase

| Fase | Isi | Status |
|---|---|---|
| 1–2 | Scraper RSS + quotes Yahoo | selesai |
| 3 | Filter saham, dedup, kategori, skor | selesai |
| 3.1 | Bersihkan kontaminasi berita lama (batas umur + deteksi halaman rubrik) | **selesai, terverifikasi** |
| 4 | UI: pencarian, toggle Material, badge ticker klik-able, filter bar | selesai — **belum diverifikasi visual di browser** |
| 5 | Health endpoint `/api/health/feeds` | selesai |
| 6 | `git init` + `.gitignore` + repo publik | selesai |
| 6.1 | README publik, generator dipindah ke `tools/`, dataset keluar dari `assets/` | selesai |
| 7 | Watchlist development | belum mulai — lihat `documentation/watchlist-development.md` |
| 8 | Deploy live ke Railway — `https://britasahamoe.my.id` | **live**, 18/18 feed ok, 366 artikel (verifikasi luar 2026-12-22) |

**Utang teknis yang masih terbuka:**

1. Belum ada arsip berita → pencarian maksimal 3 hari.
2. `POPULAR_TICKERS` duplikat fungsi dengan `ISSUERS`.
3. Belum ada test otomatis (semua verifikasi manual).
4. Detik Finance RSS kadang timeout 15 dtk; feed lain tetap jalan, tapi pada
   siklus itu berita Detik hilang sampai refresh berikutnya.

---

## 15. Referensi

- `documentation/watchlist-development.md` — rencana Fase 7, ikut ter-commit.
- Riset lokal (`tmp/improvement-kah.txt`, `tmp/tambahan-rss-feed.txt`,
  `tmp/daftar_lengkap_rss_feed_berita_nasional_internasional.md`,
  `tmp/daftar_exclude_include_keywords_berita_saham.js`) **gitignored** dan
  tidak ikut repo — hanya ada di mesin lokal. Daftar kata kunci yang benar-benar
  berlaku ada langsung di `newsFilter.js`, bukan di file riset itu.
