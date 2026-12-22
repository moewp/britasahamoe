# Watchlist Development — Rencana Fitur britasahamoe

> Dokumen perencanaan. **Tidak ada kode yang diubah oleh file ini.**
> Dibuat: 2026-12-02 · Basis: kode `saham-hub` (repo: `github.com/moewp/britasahamoe`).

---

## 1. Baseline: apa yang SUDAH jalan hari ini

| Area | Status | Bukti di kode |
|---|---|---|
| Feed berita | 18 feed RSS (15 media), `Promise.allSettled` + timeout 15 s | `config.js` → `FEEDS` |
| Filter khusus saham | include + exclude keyword, word-boundary | `newsFilter.js` |
| Auto-tag emiten | 959 emiten IDX-IC + alias kurasi (nama → ticker + sektor) | `newsIssuers.js` + `idx-tickers.js` |
| Skor urgensi | +10 material, +5 ada ticker, −5 noise | `evaluateStockArticle()` |
| Dedup | URL ternormalisasi + Jaccard judul ≥ 0,62 | `newsService.js` |
| Kategori | Corp Action → Fundamental → Market → Saham | `detectCategory()` |
| Batas umur berita | 72 jam + toleransi masa depan 60 mnt | `NEWS_MAX_AGE_MS` |
| Harga saham | Yahoo Finance chart, cache 60 dtk | `quotesService.js` |
| Cache disk | `.cache/news.json`, `.cache/quotes.json` | `cacheStore.js` |
| UI | tabs kategori, chip sumber, pencarian, toggle Material, badge ticker klik-able | `public/app.js` |

### Yang BELUM ada (ini pokok dokumen ini)

1. **Watchlist masih hard-coded.** `config.js` → `defaultWatchlist` berisi 9 entri
   (`IHSG, BBCA, BBRI, BMRI, TLKM, ASII, ADRO, GOTO, UNVR`). Bisa di-override
   hanya lewat env `WATCHLIST_JSON` — user tidak bisa mengubahnya dari UI.
2. **Watchlist cuma dipakai untuk bar harga di atas.** Tidak dipakai untuk
   memfilter, memprioritaskan, atau memberi notifikasi berita.
3. **Badge ticker di kartu berita hanya filter sementara** (`state.ticker`),
   hilang saat reload — tidak menambah ke watchlist.
4. **Tidak ada halaman/panel watchlist.** Tidak ada tempat melihat
   "emiten saya: harga + berita + skor tertinggi".

---

## 2. Fokus utama: Fase 7 — Watchlist Development

Target akhir: *"Saya buka britasahamoe, langsung lihat 9 emiten saya: harga,
perubahan, berapa berita baru hari ini, dan berita paling material yang
menyebut emiten saya."*

### 7.1 — Model data & persistensi watchlist

**Tujuan:** watchlist bisa diubah tanpa restart, tersimpan antar sesi.

**Perubahan file:**

- `config.js` — `WATCHLIST` menjadi nilai awal (seed), bukan satu-satunya sumber.
- `watchlistService.js` *(baru)* — baca/tulis `.cache/watchlist.json` lewat
  `cacheStore.js` (`readCache('watchlist')` / `writeCache`). Bentuk data:

```js
// .cache/watchlist.json  (dibungkus cacheStore: { savedAt, data })
{ savedAt: 1764..., data: [
  { label: 'BBCA', yfSymbol: 'BBCA.JK', note: '', addedAt: '2026-12-02T...' },
  { label: 'IHSG', yfSymbol: '^JKSE',  note: '', addedAt: '2026-12-02T...' }
]}
```

- Validasi entri: `label` wajib `^[A-Z0-9]{1,6}$` atau `IHSG`; `yfSymbol` wajib
  cocok `^(\^[A-Z]+|[A-Z]{4}\.JK)$`. Entri invalid dibuang, jangan melempar error.
- Fallback berlapis: file cache → `WATCHLIST_JSON` → `defaultWatchlist`.

**Endpoint baru:**

| Method | Path | Fungsi |
|---|---|---|
| `GET` | `/api/watchlist` | daftar entri + status validasi |
| `POST` | `/api/watchlist` | body `{ label }` → derive `yfSymbol`, tolak duplikat (409) |
| `DELETE` | `/api/watchlist/:label` | hapus 1 entri (404 kalau tak ada) |

**Kriteria selesai:** tambah `MDKA` → restart server → `MDKA` masih ada di
bar harga. Hapus `GOTO` → hilang dari bar dan tidak muncul lagi setelah restart.

**Risiko:** `.cache/` bisa terhapus user → jangan sampai service crash; selalu
kembali ke seed default.

### 7.2 — Panel "My Watchlist" di UI

**Tujuan:** user punya satu tempat untuk emiten pilihannya.

**Perubahan file:**

- `public/index.html` — tambah `<section class="watchlist" id="watchlistPanel">`
  di antara header dan `<main class="feed">`. Isi: judul, tombol `+ Tambah`,
  daftar kartu emiten, dan empty-state.
- `public/style.css` — `.watchlist`, `.watchlist__grid`, `.watchlist__card`
  (pakai variabel tema yang sudah ada: `--bg`, `--card`, `--text`, `--muted`,
  `--border`, `--up`, `--down`). Jangan hardcode warna.
- `public/app.js` — `state.watchlist = []`, `loadWatchlist()`, `renderWatchlist()`,
  `addToWatchlist(label)`, `removeFromWatchlist(label)`. Pola tetap seperti
  fungsi lain: `esc()` untuk semua teks dinamis, delegasi event di container.

**Tiap kartu emiten berisi:**
`label` · harga · `changePct` (warna up/down) · jumlah berita 72 jam terakhir ·
skor tertinggi · tombol `✕` untuk hapus.

**Kriteria selesai:** dengan 9 emiten seed, panel tampil tanpa error di Console,
responsif di lebar 360 px (grid 2 kolom → 1 kolom), dan tema gelap konsisten.

### 7.3 — Integrasi watchlist ke feed berita

**Tujuan:** berita emiten watchlist dapat prioritas, bukan tercampur rata.

**Perubahan file:** `public/app.js` (`filteredNews()`, `renderNews()`),
`public/index.html` (chip filter baru).

- Tambah chip **"Watchlist saja"** di `#sourceTabs` (atau baris terpisah agar
  semantik sumber tidak tercampur). Nilai: `state.watchlistOnly`.
- Di `filteredNews()`, tambahkan:

```js
if (state.watchlistOnly) {
  const wl = new Set(state.watchlist.map((w) => w.label));
  if (!(n.tickers || []).some((t) => wl.has(t))) return false;
}
```

- Opsional (disarankan menyusul, bukan sekaligus): beri penanda visual
  `★` pada kartu yang menyebut emiten watchlist, dan urutkan grup itu lebih dulu.

**Kriteria selesai:** mengaktifkan chip hanya menyisakan berita yang punya
irisan `tickers` dengan watchlist. Saat watchlist kosong, chip disabled dengan
tooltip "Watchlist masih kosong".

### 7.4 — Badge ticker: "klik = filter", tambah aksi "＋ watchlist"

**Masalah:** saat ini klik badge hanya mengisi `state.ticker` (filter sementara).
User tidak bisa menambah emiten dari berita yang sedang dibaca.

**Rencana:** jangan ubah perilaku klik (sudah terbukti berguna). Tambahkan
tombol kecil `＋` di dalam badge. Handler `feed.addEventListener('click')` yang
ada sudah memakai `closest('[data-ticker]')`, jadi tambahkan pengecekan
`e.target.closest('[data-add-watchlist]')` **sebelum** cabang `data-ticker`.

**Kriteria selesai:** klik `＋` pada badge `MDKA` → masuk watchlist, panel
ter-refresh, ada konfirmasi singkat, dan tidak membuka detail overlay.

### 7.5 — Notifikasi berita material untuk emiten watchlist

**Tujuan:** berita skor tinggi yang menyebut emiten watchlist tidak terlewat.

**Pendekatan hemat (tanpa backend push):** saat `loadNews()` berikutnya,
deteksi item dengan `isMaterial === true` + `tickers` beririsan watchlist +
`url` belum pernah dilihat (`localStorage['seenMaterialUrls']`). Tampilkan
badge/toast di UI.

**Kalau nanti butuh push sungguhan** (Telegram/Discord/WA), itu masuk fase
terpisah di server: cron di jam bursa WIB, filter sama, kirim artikel baru saja.
**Butuh kredensial** → simpan di `.env`, jangan commit.

**Kriteria selesai:** artikel material baru muncul sebagai notifikasi sekali
saja (tidak berulang setiap polling 5 menit).

---

## 3. Pekerjaan pendukung yang dibutuhkan watchlist

| # | Item | Kenapa perlu | Ukuran |
|---|---|---|---|
| A | Perkuat alias kurasi untuk emiten watchlist | 959 emiten sudah tercakup lewat nama resmi, tapi judul berita sering memakai nama pendek ("Bank Mandiri", "PGN", "Adaro") yang hanya ter-tag kalau aliasnya dikurasi. Emiten watchlist tanpa alias = fitur 7.3/7.5 buta untuk emiten itu | kecil |
| B | Satukan `POPULAR_TICKERS` ke lookup `ISSUERS` | Pengaman ticker di `newsFilter.js` masih daftar terpisah dari `ISSUERS`; dua sumber kebenaran rawan melenceng | kecil |
| C | Validasi `yfSymbol` sebelum disimpan | Simbol salah bikin `quotesService` gagal per-entri (sudah ditangani `try/catch`, tapi user tidak dapat feedback) | kecil |
| D | Endpoint `GET /api/watchlist/quotes` | Panel butuh harga + berita per emiten dalam 1 request, bukan N request | kecil |
| E | Arsip berita (SQLite/JSON append) | Tanpa arsip, "berapa berita 7 hari terakhir per emiten" tidak bisa dijawab | besar |

---

## 4. Urutan pengerjaan yang disarankan

1. **7.1** model data + 3 endpoint (tanpa UI) → uji pakai `curl`.
2. **7.2** panel read-only dari data 7.1 (belum ada tombol tambah/hapus).
3. **7.2 lanjutan** tombol tambah/hapus → baru sambungkan ke endpoint.
4. **7.4** tombol `＋` di badge (dampak paling kecil, cepat menang).
5. **7.3** chip "Watchlist saja" + penanda `★`.
6. **7.5** notifikasi lokal.
7. **A/B** perluasan lookup emiten (bisa paralel sejak awal).

Alasan urutan: data dulu, UI belakangan. Jangan bikin panel yang memanggil
endpoint yang belum ada.

---

## 5. Di luar cakupan (jangan dicampur ke fase ini)

- Autentikasi / multi-user. Watchlist diasumsikan **single-user lokal**.
- Sinkronisasi watchlist ke cloud.
- Rekomendasi saham otomatis ("beli X"). Produk ini alat informasi, bukan
  saran investasi — disclaimer di `index.html` harus tetap.
- Backtest / chart historis.

---

## 6. Definisi selesai (definition of done) Fase 7

- [ ] Watchlist bisa ditambah/hapus dari UI dan bertahan setelah restart.
- [ ] Panel menampilkan harga, %perubahan, jumlah berita, skor tertinggi.
- [ ] Chip "Watchlist saja" memfilter feed dengan benar.
- [ ] Klik `＋` di badge menambah emiten tanpa membuka overlay.
- [ ] Tidak ada error di Console browser; `node --check` lulus semua file JS.
- [ ] `GET /api/health/feeds` tidak menunjukkan regresi pipeline — `failed` hanya
      berisi feed yang memang sedang timeout (Detik Finance sesekali 15 dtk).
- [ ] Semua teks dinamis dilewatkan `esc()` (tidak ada XSS lewat judul berita).

---

## 7. Catatan teknis saat mulai coding

- **Node v26** → `fetch` global dan `process.loadEnvFile()` sudah tersedia.
  Jangan tambah `dotenv` / `node-fetch` / `axios`.
- Express 4: `app.delete('/api/watchlist/:label')` aman. Untuk `POST` dengan
  body JSON, tambahkan `app.use(express.json())` di `server.js`
  (**belum ada saat ini** — kalau lupa, `req.body` akan `undefined`).
- `cacheStore.js` menulis sinkron (`writeFileSync`) — cukup untuk payload kecil,
  jangan dipakai untuk arsip berita besar.
- Semua `catch` di service ini sengaja "diam" (best-effort). Ikuti pola itu.
- Jalankan `node --check <file>` setelah setiap edit.
