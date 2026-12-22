/**
 * Filter berita saham / pasar modal.
 * Awalnya disusun dari riset kata kunci terpisah; daftar yang berlaku sekarang
 * ada di file ini, bukan di dokumen lain.
 *
 * Keunggulan dibanding filter `String.includes()` polos:
 *  - Pakai word boundary (\b) → keyword pendek ("lot", "per", "gol", "ara")
 *    tidak salah match pada potongan kata lain ("plot", "perusahaan", "golongan").
 *  - Punya detektor kode ticker BEI di dalam kurung, mis. "PT Bank ... (BBCA)".
 *  - Logic include + exclude agar tidak gampang false positive.
 */

// --- Kata kunci yang menandakan berita BUKAN pasar modal ---
const EXCLUDE_KEYWORDS = [
  // Olahraga
  'persija', 'persib', 'persebaya', 'arema', 'bali united', 'timnas', 'pssi',
  'fifa', 'uefa', 'piala dunia', 'piala asia', 'piala aff', 'liga 1', 'liga 2',
  'liga inggris', 'premier league', 'la liga', 'serie a', 'bundesliga',
  'liga champions', 'champions league', 'europa league', 'real madrid',
  'barcelona', 'manchester united', 'manchester city', 'liverpool', 'arsenal',
  'chelsea', 'juventus', 'ac milan', 'inter milan', 'bayern munchen', 'psg',
  'hattrick', 'penalti', 'offside', 'kiper', 'striker', 'gelandang',
  'bursa transfer', 'transfer pemain', 'shin tae-yong', 'patrick kluivert',
  'messi', 'ronaldo', 'mbappe', 'haaland', 'bulutangkis', 'pbsi', 'bwf',
  'all england', 'thomas cup', 'uber cup', 'sudirman cup', 'motogp',
  'formula 1', 'pebalap', 'mandalika', 'nba', 'proliga', 'wimbledon',
  'olimpiade', 'sea games', 'asian games', 'esports', 'mobile legends',
  // Hiburan
  'selebriti', 'konser', 'artis', 'penyanyi', 'k-pop', 'kpop', 'drakor',
  'drama korea', 'bts', 'blackpink', 'sinopsis', 'sinetron', 'gosip',
  'rumor pacaran', 'raffi ahmad', 'nagita slavina', 'syahrini', 'baim wong',
  'deddy corbuzier',
  // Gaya hidup
  'resep', 'cara membuat', 'bumbu dapur', 'masakan', 'jajanan', 'kafe hits',
  'tempat nongkrong', 'destinasi wisata', 'staycation', 'glamping',
  'itinerary', 'outfit', 'ootd', 'zodiak', 'ramalan zodiak', 'shio',
  'weton', 'primbon', 'tafsir mimpi', 'mbti',
  // Kesehatan tips
  'gejala', 'manfaat buah', 'manfaat sayur', 'khasiat', 'obat alami',
  'obat herbal', 'ibu hamil', 'menyusui', 'stunting',
  // Kriminal & cuaca
  'pembunuhan', 'mutilasi', 'mayat', 'jasad', 'bunuh diri', 'pemerkosaan',
  'pencabulan', 'pelecehan seksual', 'kdrt', 'begal', 'jambret', 'tawuran',
  'narkoba', 'sabu', 'ganja', 'ekstasi', 'judi online', 'judol',
  'slot gacor', 'kecelakaan maut', 'tabrakan', 'terguling',
  'gempa bumi', 'tsunami', 'gunung meletus', 'erupsi', 'tanah longsor',
  'banjir bandang', 'angin puting beliung', 'bmkg', 'hujan deras',
  // Tekno & lalin
  'review hp', 'spesifikasi hp', 'harga hp', 'iphone', 'samsung galaxy',
  'xiaomi', 'oppo', 'vivo', 'realme', 'cara menghapus', 'cara download',
  'cara login', 'cara daftar', 'modifikasi motor', 'modifikasi mobil',
  'ganti oli', 'ban bocor', 'tilang', 'etle', 'ganjil genap',
  // Religi & jadwal
  'jadwal sholat', 'jadwal imsak', 'jadwal buka puasa', 'niat puasa',
  'doa harian', 'tata cara sholat', 'khutbah jumat', 'ucapan lebaran',
  'ucapan idul fitri', 'ucapan natal', 'twibbon',
  // Pendidikan & loker
  'kunci jawaban', 'soal ujian', 'utbk', 'snbt', 'snbp', 'ppdb', 'spmb',
  'skripsi', 'wisuda', 'lowongan kerja', 'loker', 'cpns', 'pppk', 'casn',
  'kartu prakerja', 'bansos', 'cek bansos',
];

// --- Kata kunci yang menandakan berita PASAR MODAL ---
const STOCK_KEYWORDS = [
  // Indeks & bursa
  'ihsg', 'jci', 'bursa', 'bursa efek', 'pasar modal', 'lantai bursa',
  'lq45', 'idx30', 'idx80', 'kompas100', 'sri-kehati', 'idx bumn20',
  'indeks sektoral', 'msci', 'ftse', 'rebalancing', 'wall street',
  'dow jones', 'nasdaq', 's&p 500', 'nikkei', 'hang seng', 'kospi',
  // Saham & papan
  'saham', 'emiten', 'blue chip', 'second liner', 'third liner',
  'saham gorengan', 'saham syariah', 'growth stock', 'value stock',
  'dividend stock', 'multibagger', 'papan utama', 'papan pengembangan',
  'notasi khusus',
  // Aksi korporasi
  'corp action', 'corporate action', 'aksi korporasi', 'dividen',
  'dividend yield', 'dividend payout ratio', 'cum date', 'ex date',
  'recording date', 'payment date', 'ipo', 'initial public offering',
  'melantai di bursa', 'listing', 'delisting', 'bookbuilding',
  'prospektus', 'right issue', 'rights issue', 'hmetd', 'pmhmetd',
  'private placement', 'pmthmetd', 'waran', 'stock split',
  'pemecahan saham', 'reverse stock', 'saham bonus', 'buyback',
  'pembelian kembali saham', 'merger', 'akuisisi', 'pengambilalihan',
  'spin off', 'divestasi', 'tender offer', 'restrukturisasi utang',
  'pkpu', 'rups', 'rupst', 'rupslb', 'public expose',
  'keterbukaan informasi',
  // Perdagangan & broker
  'autorejection', 'auto rejection', 'auto reject atas', 'auto reject bawah',
  'ara', 'arb', 'suspensi', 'unsuspensi', 'gembok saham', 'uma',
  'unusual market activity', 'trading halt', 'short selling',
  'margin trading', 'fraksi harga', 'tick size', 'broker', 'sekuritas',
  'perusahaan efek', 'broker summary', 'bandarmologi', 'net buy',
  'net sell', 'foreign flow', 'capital inflow', 'capital outflow',
  'pasar reguler', 'pasar negosiasi', 'orderbook', 'rally', 'rebound',
  'koreksi sehat', 'profit taking', 'ambil untung', 'cut loss',
  'bullish', 'bearish', 'breakout', 'breakdown', 'all time high',
  'rekomendasi saham', 'target harga', 'overweight', 'underweight',
  'analisis teknikal', 'analisis fundamental',
];

// Ticker BEI populer — pengaman jika judul hanya menyebut kode emiten.
const POPULAR_TICKERS = [
  'bbca', 'bbri', 'bmri', 'bbni', 'bris', 'tlkm', 'asii', 'goto', 'bren',
  'ammn', 'tpia', 'cuan', 'adro', 'antm', 'icbp', 'indf', 'unvr', 'klbf',
  'mdka', 'pgas', 'ptba', 'itmg', 'untr', 'cpin', 'pani', 'dssa', 'dcii',
  'byan', 'inko', 'smgr', 'intp', 'excl', 'isat', 'towr', 'hmsp', 'ggrm',
  'medc', 'ctra', 'pwon', 'inkp', 'tkim', 'mbma', 'hrum',
];

// Lookup emiten → alias nama + sektor (untuk auto-tagging).
// Sumber tunggal: newsIssuers.js (gabungan hasil generate IDX-IC + alias kurasi).
const ISSUERS = require('./newsIssuers');

// --- Index kata → kandidat emiten (perbaikan performa) ---
//
// Sebelumnya `evaluateStockArticle` menguji SEMUA regex alias untuk SETIAP
// artikel. Dengan 62 emiten itu masih wajar, tapi lookup sekarang memuat 959
// emiten (1.056 alias) → ~370.000 tes regex per refresh (~350 artikel), dan
// itu berjalan di jalur sinkron sehingga response API ikut tertahan.
//
// Solusi: petakan token pertama tiap alias → daftar emiten kandidat. Artikel
// hanya diuji terhadap emiten yang salah satu tokennya muncul di teks. Karena
// setiap alias pasti mengandung kata pertamanya, tidak ada match yang hilang.
const ISSUER_TOKEN_INDEX = new Map();

// Kata yang terlalu umum untuk dijadikan kunci index: hampir selalu muncul di
// judul berita pasar modal mana pun, sehingga justru mengembalikan ratusan
// kandidat dan menghapus manfaat index. Alias yang seluruhnya terdiri dari kata
// umum tetap didaftarkan lewat kata terakhirnya (lihat di bawah).
const TOO_COMMON = new Set([
  'bank', 'group', 'indonesia', 'internasional', 'international', 'persero',
  'perseroan', 'pt', 'tbk', 'the', 'and', 'of', 'dan', 'sumber', 'bumi',
  'mega', 'multi', 'karya', 'energi', 'sarana', 'media', 'global', 'prima',
]);

function tokenize(text) {
  return String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

// Kata kunci index untuk sebuah alias: kata pertama yang tidak terlalu umum.
// Kalau semua kata umum, pakai kata terakhir (alias tetap punya kunci).
function indexKeyOf(alias) {
  const tokens = tokenize(alias).filter((t) => !TOO_COMMON.has(t) && t !== 'tbk');
  if (tokens.length === 0) return null;
  return tokens[0];
}

function addToIndex(key, entry) {
  if (!key) return;
  if (!ISSUER_TOKEN_INDEX.has(key)) ISSUER_TOKEN_INDEX.set(key, new Set());
  ISSUER_TOKEN_INDEX.get(key).add(entry);
}

// Bangun daftar {ticker, sector, patterns} dari lookup emiten.
// Regex pakai word-boundary agar "bca" tidak match "subca".
const ISSUER_MATCHERS = Object.entries(ISSUERS).map(
  ([ticker, { names, sector }]) => ({
    ticker: ticker.toUpperCase(),
    sector: sector || null,
    patterns: names.map((n) => new RegExp(`\\b${escapeRegex(n)}\\b`, 'i')),
  })
);

for (const entry of ISSUER_MATCHERS) {
  const seen = new Set();
  for (const pattern of entry.patterns) {
    // Ambil teks alias asli dari source regex agar tokenisasi konsisten.
    const key = indexKeyOf(pattern.source.replace(/^\$?\\b|\\b\$?$/g, ''));
    if (key && !seen.has(key)) {
      seen.add(key);
      addToIndex(key, entry);
    }
  }
  // Fallback: kalau tidak ada kunci sama sekali, selalu uji emiten ini.
  if (seen.size === 0) addToIndex('*', entry);
}

/**
 * Ambil kandidat emiten untuk sebuah teks.
 * Hanya emiten yang tokennya muncul di teks yang akan diuji regex-nya.
 */
function candidateIssuers(combined) {
  const tokens = tokenize(combined);
  const out = new Set();
  for (const t of tokens) {
    const bucket = ISSUER_TOKEN_INDEX.get(t);
    if (bucket) for (const e of bucket) out.add(e);
  }
  const always = ISSUER_TOKEN_INDEX.get('*');
  if (always) for (const e of always) out.add(e);
  return out;
}

// --- Kata material / hard catalyst (+skor tinggi) ---
const MATERIAL_KEYWORDS = [
  'dividen', 'dividen tunai', 'dividen saham', 'right issue', 'rights issue',
  'tender offer', 'akuisisi', 'pengambilalihan', 'merger', 'suspensi',
  'uma', 'unusual market activity', 'delisting', 'pkpu', 'laba bersih',
  'rugi bersih', 'kontrak baru', 'buyback', 'pembelian kembali saham',
  'stock split', 'pemecahan saham', 'saham bonus', 'ipo', 'initial public offering',
  'labrug', 'laba', 'laba neto', 'pendapatan bersih', 'rups', 'keterbukaan informasi',
];

// --- Kata noise / artikel rutin (−skor) ---
const NOISE_KEYWORDS = [
  'prediksi ihsg', 'rekomendasi saham hari ini', 'intip pergerakan',
  'menu saham', 'sinyal teknikal', 'analisis teknikal', 'target harga',
  'saham hari ini', 'rekomendasi beli', 'koreksi sehat', 'profit taking',
];

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// --- Deteksi "halaman rubrik / indeks topik" (bukan artikel berita) ---
//
// Google News RSS kadang mengembalikan halaman landing rubrik situs media
// sebagai item, mis. "Berita Harian Market, Saham dan Investasi Terkini" atau
// "Emitennews.com - Berita Emiten dan Investasi". Item seperti ini bukan
// berita, tanggalnya bisa bertahun-tahun lalu, dan mengotori feed.
//
// Ciri khasnya (dipakai bersama, bukan tunggal, agar aman):
//  1. Diawali kata rubrik: "Berita" / "Informasi" / "Kabar" / "News".
//  2. Diakhiri kata deiktik waktu: "Terkini" / "Terbaru" / "Hari Ini" / dst.
//  3. Isinya enumerasi topik (ada koma atau kata "dan"/"or").
//  ATAU diawali nama domain mentah (mis. "Emitennews.com - ..."), yang tidak
//  pernah terjadi pada judul berita sungguhan.
const SECTION_PAGE_PREFIX = /^(berita|informasi|kabar|news)\b/i;
const SECTION_PAGE_TAIL =
  /\b(terkini|terbaru|terlengkap|terupdate|terhangat|terpopuler|hari ini)\s*[.!?]*$/i;
const SECTION_PAGE_ENUM = /(,|\bdan\b|\bor\b|\b&amp;\b|&)/i;
const LEADING_DOMAIN =
  /^(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|co\.id|co|id|net|tv|org)\s*[-–—|]\s*\S/i;

// Segmen rubrik yang menempel di belakang judul, mis.
// "… Investasi Terkini - Bisnis.com - Market". Dibuang sebelum pengujian agar
// pola awal/akhir judul terlihat. Hanya berlaku di dalam fungsi deteksi ini.
const TRAILING_SEGMENTS = /(?:\s+[-–—|]\s+[^-–—|]{2,30})+$/;

/**
 * Apakah judul ini tampak seperti halaman rubrik/indeks topik, bukan berita?
 * Fungsi ini sengaja murni berbasis judul; pemanggil tetap harus memakai
 * pengaman tambahan (skor <= 0 dan tanpa ticker) sebelum membuang artikel.
 * @param {string} title
 * @returns {boolean}
 */
function looksLikeSectionPage(title = '') {
  const raw = String(title).trim();
  if (!raw) return false;
  if (LEADING_DOMAIN.test(raw)) return true;

  // Versi tanpa segmen rubrik di belakang, untuk uji pola awalan/akhiran.
  const t = raw.replace(TRAILING_SEGMENTS, '').trim();
  if (!t) return false;
  return (
    SECTION_PAGE_PREFIX.test(t) && SECTION_PAGE_TAIL.test(t) && SECTION_PAGE_ENUM.test(t)
  );
}

// Word-boundary regex per keyword (case-insensitive) agar kata pendek aman.
const EXCLUDE_PATTERNS = EXCLUDE_KEYWORDS.map(
  (k) => new RegExp(`\\b${escapeRegex(k)}\\b`, 'i')
);
const STOCK_PATTERNS = [...STOCK_KEYWORDS, ...POPULAR_TICKERS].map(
  (k) => new RegExp(`\\b${escapeRegex(k)}\\b`, 'i')
);

// Detektor "(BBCA)" → kode emiten 4 huruf kapital di dalam kurung.
const IDX_TICKER_REGEX = /\(([A-Z]{4})\)/g;

// Regex material & noise (word-boundary, case-insensitive).
const MATERIAL_PATTERNS = MATERIAL_KEYWORDS.map(
  (k) => new RegExp(`\\b${escapeRegex(k)}\\b`, 'i')
);
const NOISE_PATTERNS = NOISE_KEYWORDS.map(
  (k) => new RegExp(`\\b${escapeRegex(k)}\\b`, 'i')
);

/**
 * Evaluasi berita: validitas + auto-tag ticker/sektor + skor urgensi.
 * @param {string} title
 * @param {string} description
 * @returns {{
 *   isValidStockNews: boolean,
 *   tickers: string[],
 *   sector: string|null,
 *   score: number,
 *   isMaterial: boolean,
 * }}
 */
function evaluateStockArticle(title = '', description = '') {
  try {
    const combined = `${title} ${description}`;

    // --- 1) Kumpulkan ticker terdeteksi (dipakai juga untuk keabsahan) ---
    const tickers = [];

    // a) Kode emiten di dalam kurung, mis. "(BBCA)".
    let m;
    IDX_TICKER_REGEX.lastIndex = 0;
    while ((m = IDX_TICKER_REGEX.exec(combined)) !== null) {
      if (!tickers.includes(m[1])) tickers.push(m[1]);
    }

    // b) Nama perusahaan → ticker (auto-tag dari lookup emiten).
    // Hanya emiten kandidat (token aliasnya muncul di teks) yang diuji regex.
    let sector = null;
    let issuerHit = false;
    for (const issuer of candidateIssuers(combined)) {
      const hit = issuer.patterns.some((re) => re.test(combined));
      if (hit) {
        issuerHit = true;
        if (!tickers.includes(issuer.ticker)) tickers.push(issuer.ticker);
        if (!sector && issuer.sector) sector = issuer.sector;
      }
    }

    // --- 2) Keabsahan (filter biner + nama emiten dari lookup) ---
    const excludeHit = EXCLUDE_PATTERNS.some((re) => re.test(combined));
    const stockHit =
      STOCK_PATTERNS.some((re) => re.test(combined)) ||
      IDX_TICKER_REGEX.test(combined) ||
      issuerHit;
    IDX_TICKER_REGEX.lastIndex = 0; // reset regex global
    const isValidStockNews = stockHit && !excludeHit;

    // --- 3) Weighted scoring ---
    let score = 0;
    const isMaterial = MATERIAL_PATTERNS.some((re) => re.test(combined));
    if (isMaterial) score += 10;            // katalis keras
    if (tickers.length > 0) score += 5;     // menyebut emiten spesifik
    if (NOISE_PATTERNS.some((re) => re.test(combined))) score -= 5; // artikel rutin

    return { isValidStockNews, tickers, sector, score, isMaterial };
  } catch (err) {
    console.error('[newsFilter] gagal evaluasi berita:', err.message);
    return {
      isValidStockNews: false, tickers: [], sector: null, score: 0, isMaterial: false,
    };
  }
}

module.exports = { evaluateStockArticle, looksLikeSectionPage };

