// Konfigurasi sumber RSS finansial/saham Indonesia.
// Semua feed dipilih dari kolom market/pasar modal (bukan berita umum).
// Kalau ada feed mati, scraper akan melewatinya tanpa crash.

// Muat variabel dari file .env (opsional) tanpa dependency tambahan.
// process.loadEnvFile tersedia di Node >= 20.12 / 21+. Diamkan kalau tidak ada.
if (typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile();
  } catch (e) {
    // .env tidak ada / tidak terbaca -> cukup pakai env proses apa adanya
  }
}

// Daftar emiten + IHSG untuk ticker. yfSymbol = kode di Yahoo Finance
// (Jakarta pakai suffix .JK, IHSG = ^JKSE). label = kode tampil di UI.
// Bisa di-override via env WATCHLIST_JSON (array of {label, yfSymbol}).
const defaultWatchlist = [
  { label: 'IHSG', yfSymbol: '^JKSE' },
  { label: 'BBCA', yfSymbol: 'BBCA.JK' },
  { label: 'BBRI', yfSymbol: 'BBRI.JK' },
  { label: 'BMRI', yfSymbol: 'BMRI.JK' },
  { label: 'TLKM', yfSymbol: 'TLKM.JK' },
  { label: 'ASII', yfSymbol: 'ASII.JK' },
  { label: 'ADRO', yfSymbol: 'ADRO.JK' },
  { label: 'GOTO', yfSymbol: 'GOTO.JK' },
  { label: 'UNVR', yfSymbol: 'UNVR.JK' },
];

let watchlist = defaultWatchlist;
if (process.env.WATCHLIST_JSON) {
  try {
    const parsed = JSON.parse(process.env.WATCHLIST_JSON);
    if (Array.isArray(parsed)) {
      watchlist = parsed;
    }
  } catch (e) {
    // fallback ke default kalau env invalid JSON
  }
}

// Batas umur artikel berita yang masih dianggap relevan (jam).
// Default 72 jam (3 hari). Ini penting karena beberapa sumber menyodorkan
// backlog lama: feed rubrik CNBC (mis. "mymoney") bisa memuat artikel
// berminggu-minggu ke belakang, dan trik Google News RSS dapat mengembalikan
// halaman indeks rubrik yang tanggalnya bertahun-tahun lalu.
// Override: env NEWS_MAX_AGE_HOURS.
const DEFAULT_NEWS_MAX_AGE_HOURS = 72;
let newsMaxAgeHours = DEFAULT_NEWS_MAX_AGE_HOURS;
if (process.env.NEWS_MAX_AGE_HOURS) {
  const n = Number(process.env.NEWS_MAX_AGE_HOURS);
  if (Number.isFinite(n) && n > 0) newsMaxAgeHours = n;
}

// Toleransi tanggal "di masa depan" (menit). Jam server media kadang meleset
// beberapa puluh menit; artikel dengan publishedAt lebih jauh dari toleransi
// ini dianggap tanggalnya rusak. Override: env NEWS_MAX_FUTURE_MINUTES.
const DEFAULT_NEWS_MAX_FUTURE_MINUTES = 60;
let newsMaxFutureMinutes = DEFAULT_NEWS_MAX_FUTURE_MINUTES;
if (process.env.NEWS_MAX_FUTURE_MINUTES) {
  const n = Number(process.env.NEWS_MAX_FUTURE_MINUTES);
  if (Number.isFinite(n) && n >= 0) newsMaxFutureMinutes = n;
}

module.exports = {
  // Berapa lama cache berita (ms). 10 menit = hormati server sumber.
  NEWS_CACHE_MS: 10 * 60 * 1000,

  // Batas umur artikel (ms): artikel lebih tua dari ini dibuang saat refresh.
  NEWS_MAX_AGE_MS: newsMaxAgeHours * 60 * 60 * 1000,

  // Toleransi tanggal di masa depan (ms): lebih dari ini dianggap invalid.
  NEWS_MAX_FUTURE_MS: newsMaxFutureMinutes * 60 * 1000,

  // Sumber RSS khusus pasar modal yang SUDAH DIVERIFIKASI aktif.
  // Termasuk trik Google News RSS untuk media tanpa RSS resmi (Bisnis, Katadata, EmitenNews, IDX).
  FEEDS: [
    { name: 'CNBC Indonesia', url: 'https://www.cnbcindonesia.com/market/rss' },
    { name: 'CNBC Indonesia', url: 'https://www.cnbcindonesia.com/mymoney/rss' },
    { name: 'CNBC Indonesia', url: 'https://www.cnbcindonesia.com/research/rss' },
    { name: 'Kontan', url: 'https://investasi.kontan.co.id/rss' },
    { name: 'Kontan', url: 'https://keuangan.kontan.co.id/rss' },
    { name: 'Detik Finance', url: 'https://finance.detik.com/rss' },
    { name: 'CNN Indonesia', url: 'https://www.cnnindonesia.com/ekonomi/rss' },
    { name: 'Antara', url: 'https://www.antaranews.com/rss/ekonomi-bursa.xml' },
    { name: 'Liputan6', url: 'https://feed.liputan6.com/rss/bisnis' },
    {
      name: 'Bisnis.com',
      url: 'https://news.google.com/rss/search?q=site:market.bisnis.com+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    {
      name: 'Katadata',
      url: 'https://news.google.com/rss/search?q=site:katadata.co.id+saham+OR+emiten+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    {
      name: 'EmitenNews',
      url: 'https://news.google.com/rss/search?q=site:emitennews.com+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    {
      name: 'IDX Channel',
      url: 'https://news.google.com/rss/search?q=site:idxchannel.com+market+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    // Google News feeds untuk sumber tanpa RSS langsung yang terverifikasi.
    {
      name: 'Bloomberg Technoz',
      url: 'https://news.google.com/rss/search?q=site:bloombergtechnoz.com+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    {
      name: 'Kompas Money',
      url: 'https://news.google.com/rss/search?q=site:money.kompas.com+saham+OR+emiten+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    {
      name: 'Investor.id',
      url: 'https://news.google.com/rss/search?q=site:investor.id+saham+OR+emiten+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    {
      name: 'InvestorTrust',
      url: 'https://news.google.com/rss/search?q=site:investortrust.id+saham+OR+emiten+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
    {
      name: 'TradingView',
      url: 'https://news.google.com/rss/search?q=site:tradingview.com/news+Indonesia+saham+when:1d&hl=id&gl=ID&ceid=ID:id',
    },
  ],

  // Harga saham: berapa lama cache quotes (ms). 60 dtk = hormat rate limit
  // Yahoo Finance sekaligus cukup segar untuk ticker.
  QUOTES_CACHE_MS: 60 * 1000,

  WATCHLIST: watchlist,

  // CATATAN: Filter kata kunci saham sudah dipindah ke modul `newsFilter.js`
  // (word-boundary regex + detektor ticker BEI), jadi tidak perlu lagi
  // STOCK_KEYWORDS/EXCLUDE_KEYWORDS di sini.
};
