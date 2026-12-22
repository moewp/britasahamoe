# Catatan Penting — Project britamoe (saham-hub)

> Ringkasan hal-hal yang **wajib diketahui** sebelum menyentuh kode ini.
> Terakhir diperbarui: 2026-12-02.

---

## 1. Identitas project

| Item | Nilai |
|---|---|
| Nama paket | `idx-saham-hub` (nama tampil UI: **britamoe**) |
| Folder | `d:\m\projectmoe\saham-hub` |
| Tujuan | Portal berita & harga saham Indonesia (IDX), fokus saham |
| Runtime | Node **v26.13.1** (native `fetch`, `process.loadEnvFile`) |
| Framework | Express **4.19.2** + `rss-parser` **3.13.0** |
| Dependency | **Hanya 2** — jangan tambah tanpa alasan kuat |
| Frontend | HTML + CSS + JS vanilla (tanpa build step, tanpa framework) |
| Database | **Tidak ada.** Persistensi = file JSON di `.cache/` |
| Git | **Belum di-`init`** |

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
| `server.js` | 78 | Express app, 5 route, static serving |
| `config.js` | 115 | `.env` loader, `WATCHLIST`, `FEEDS` (13), konstanta cache & umur berita |
| `newsService.js` | 402 | Fetch RSS, saring umur, filter, dedup, kategori, cache |
| `newsFilter.js` | 272 | `evaluateStockArticle()`, `looksLikeSectionPage()`, keyword & regex |
| `newsIssuers.js` | 97 | Lookup **62 emiten** → `{ names, sector }` |
| `quotesService.js` | 147 | Yahoo Finance chart API, cache 60 dtk |
| `cacheStore.js` | 60 | `readCache()` / `writeCache()` JSON sinkron |
| `public/index.html` | 158 | Struktur UI + info sheet |
| `public/app.js` | 387 | Semua logika UI (vanilla, tanpa modul) |
| `public/style.css` | 719 | Tema light/dark via CSS variable |
| `assets/` | — | logo, ikon (png) |
| `tmp/` | — | **Dokumen riset & rencana — bukan kode yang di-serve** |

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

---

## 4. Pipeline berita (urutan pasti)

```
13 feed RSS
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
2. **`WATCHLIST` di `config.js`** (9 emiten hard-coded) vs `ISSUERS` (62 emiten).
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

Hasil verifikasi terakhir: 13/13 feed OK, 255 artikel, **0 artikel > 72 jam**,
0 halaman rubrik tersisa.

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

`.env` **jangan pernah di-commit** (belum ada `.gitignore` — ini risiko nyata).

---

## 9. Cache disk

`.cache/news.json` (~147 KB) dan `.cache/quotes.json` (~0,7 KB),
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
  `{ news, quotes, cat, src, q, ticker, materialOnly, theme }`.
  Menambah filter baru = tambah field di sini + logika di `filteredNews()`.
- **`filteredNews()`** (baris 139) adalah satu-satunya tempat filter. Jangan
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
- Gagal 1 simbol tidak menggagalkan yang lain (`Promise.allSettled`).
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
| 6 | `git init` + `.gitignore` | **ditunda** atas permintaan user |
| 7 | Watchlist development | belum mulai — lihat `tmp/watchlist-development.md` |

**Utang teknis yang masih terbuka:**

1. Belum ada `.gitignore` → `.env` dan `.cache/` berisiko ter-commit.
2. Belum ada arsip berita → pencarian maksimal 3 hari.
3. `newsIssuers.js` baru 62 emiten dari ±900 emiten BEI.
4. `POPULAR_TICKERS` duplikat fungsi dengan `ISSUERS`.
5. Belum ada test otomatis (semua verifikasi manual).

---

## 15. Referensi

- `tmp/improvement-kah.txt` — riset 5 area upgrade pipeline (dedup lintas
  media, auto-tagging, weighted scoring, efisiensi fetch, sentimen).
- `tmp/daftar_exclude_include_keywords_berita_saham.js` — sumber kata kunci
  yang dipakai `newsFilter.js`.
- `tmp/daftar_lengkap_rss_feed_berita_nasional_internasional.md` — kandidat
  feed tambahan.
- `tmp/watchlist-development.md` — rencana Fase 7.



