// Service berita: ambil RSS, filter khusus saham, dedup, cache.
const Parser = require('rss-parser');
const cfg = require('./config');
const { evaluateStockArticle, looksLikeSectionPage } = require('./newsFilter');
const ISSUERS = require('./newsIssuers');
const { readCache, writeCache } = require('./cacheStore');

const CACHE_KEY = 'news';

// Parser dengan header UA biar feed tidak menolak request default.
const parser = new Parser({
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  },
  // Timeout per feed biar nggak menggantung.
  timeout: 15000,
});

// Muat cache disk sekali di awal supaya request pertama setelah restart
// langsung dapat data lama (tidak menunggu 13 feed).
// Cache lama ikut dipangkas: entri kedaluwarsa / bertanggal rusak dibuang,
// supaya backlog seperti artikel 2017 tidak "hidup kembali" tiap restart.
const persisted = readCache(CACHE_KEY);
const persistedItems = (persisted?.data || []).filter((item) => isFreshEnough(item.publishedAt));
if (persistedItems.length !== (persisted?.data || []).length) {
  console.log(
    `[news] pangkas cache disk: ${(persisted?.data || []).length - persistedItems.length} ` +
      'artikel kedaluwarsa dibuang'
  );
}
let cache = {
  data: persistedItems,
  fetchedAt: persisted?.savedAt || 0,
};

// Penanda refresh yang sedang berjalan (hindari fetch ganda bersamaan).
let refreshing = null;

// Status kesehatan per feed, untuk endpoint /api/health/feeds.
const feedStatus = new Map();

// Google News RSS menempelkan nama media di akhir judul: "Judul - Bisnis.com".
// Buang suffix itu supaya teks bersih & dedup judul antar media lebih akurat.
// Dibatasi hanya 1 segmen terakhir, minimal 2 kata, maks 30 karakter, dan
// tidak mengandung tanda baca akhir kalimat (hindari memotong judul asli).
function stripSourceSuffix(title = '', source = '') {
  const t = String(title).trim();
  const m = t.match(/\s[-–—|]\s([^-–—|]{2,30})$/);
  if (!m) return t;
  const tail = m[1].trim();
  if (tail.split(/\s+/).length > 3) return t;
  if (/[.,;:!?]$/.test(tail)) return t;

  // Cocokkan ke nama feed, atau pola nama media umum (xxx.com, xxx.co.id).
  const normalized = tail.toLowerCase().replace(/\.(com|co\.id|id|net|tv)$/, '');
  const src = String(source).toLowerCase().replace(/\.(com|co\.id|id|net|tv)$/, '');
  const looksLikeMedia = /\.(com|co\.id|id|net|tv)$/i.test(tail) || normalized === src;
  if (!looksLikeMedia) return t;

  return t.slice(0, m.index).trim();
}

// === Penyaringan umur artikel ===
//
// Feed rubrik (terutama CNBC "mymoney") menyodorkan backlog berminggu-minggu,
// dan trik Google News RSS bisa mengembalikan halaman indeks rubrik yang
// tanggalnya bertahun-tahun lalu. Tanpa batas umur, artikel 2017 akan terus
// ada di cache dan ikut ter-persist ke disk setiap refresh.

// Ubah publishedAt jadi timestamp (ms). Null kalau tidak bisa di-parse.
function toTimestamp(value) {
  if (!value) return null;
  const ts = new Date(value).getTime();
  return Number.isFinite(ts) ? ts : null;
}

/**
 * Apakah artikel masih dalam jendela umur yang wajar?
 * Ditolak jika: tanggal tidak valid, lebih tua dari NEWS_MAX_AGE_MS, atau
 * berada di masa depan melebihi NEWS_MAX_FUTURE_MS (jam server media meleset).
 * @param {string} publishedAt
 * @param {number} now
 * @returns {boolean}
 */
function isFreshEnough(publishedAt, now = Date.now()) {
  const ts = toTimestamp(publishedAt);
  if (ts === null) return false;
  if (now - ts > cfg.NEWS_MAX_AGE_MS) return false; // terlalu tua
  if (ts - now > cfg.NEWS_MAX_FUTURE_MS) return false; // tanggal rusak/di masa depan
  return true;
}

// Istilah aksi korporat yang sesungguhnya (bukan sekadar "material").
// Catatan: "laba"/"rugi" sengaja TIDAK masuk sini — itu laporan fundamental.
const CORP_ACTION_TERMS = [
  'dividen', 'right issue', 'rights issue', 'hmetd', 'pmhmetd', 'waran',
  'stock split', 'pemecahan saham', 'saham bonus', 'reverse stock',
  'buyback', 'pembelian kembali saham', 'tender offer',
  'akuisisi', 'pengambilalihan', 'merger', 'spin off', 'divestasi',
  'ipo', 'initial public offering', 'penawaran umum', 'bookbuilding', 'prospektus',
  'delisting', 'suspensi', 'pkpu', 'restrukturisasi utang',
  'rups', 'rupst', 'rupslb', 'public expose', 'keterbukaan informasi',
];

// Istilah laporan/kinerja keuangan → Fundamental.
// Catatan: frasa pendek rawan false positive ("per" ⊂ "perusahaan"), jadi
// pencocokan memakai word boundary, bukan includes() polos.
const FUNDAMENTAL_TERMS = [
  'laba', 'rugi', 'pendapatan', 'penjualan bersih', 'laporan keuangan',
  'kinerja keuangan', 'margin', 'ekuitas', 'belanja modal', 'capex',
  'neraca', 'arus kas', 'valuasi', 'pbv', 'eps', 'roe', 'der',
];

const CORP_ACTION_PATTERNS = CORP_ACTION_TERMS.map(
  (k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
);
const FUNDAMENTAL_PATTERNS = FUNDAMENTAL_TERMS.map(
  (k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
);

// Kategori final ditentukan berurutan: aksi korporat → fundamental → market.
// `isMaterial` hanya dipakai sebagai penanda badge, bukan penentu tunggal,
// supaya berita laba tetap masuk Fundamental (bukan Corp Action).
function detectCategory(title, summary, isMaterial = false) {
  const t = `${title} ${summary}`;
  if (CORP_ACTION_PATTERNS.some((re) => re.test(t))) return 'Corp Action';
  if (FUNDAMENTAL_PATTERNS.some((re) => re.test(t))) return 'Fundamental';
  const lower = t.toLowerCase();
  if (lower.includes('ihsg') || lower.includes('indeks') || lower.includes('bursa')) {
    return 'Market';
  }
  return 'Saham';
}

// Ambil satu feed, kembalikan array item (atau [] kalau gagal).
async function fetchFeed(feed) {
  const startedAt = Date.now();
  try {
    const result = await parser.parseURL(feed.url);
    const items = (result.items || []).map((item) => {
      // Bersihkan suffix " - <Media>" khas Google News sebelum diproses.
      const title = stripSourceSuffix(item.title || '', feed.name);
      const summary = (item.contentSnippet || item.content || '').slice(0, 300);
      return {
        title,
        summary,
        url: item.link || '',
        source: feed.name,
        // Kategori final diisi setelah evaluateStockArticle (butuh isMaterial).
        category: null,
        publishedAt: item.isoDate || item.pubDate || new Date().toISOString(),
      };
    });
    feedStatus.set(feed.url, {
      name: feed.name,
      url: feed.url,
      ok: true,
      raw: items.length,
      ms: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
      error: null,
    });
    return items;
  } catch (err) {
    // Feed mati / di-block / SSL error: lewati, jangan crash seluruh service.
    console.warn(`[feed gagal] ${feed.url}: ${err.message}`);
    feedStatus.set(feed.url, {
      name: feed.name,
      url: feed.url,
      ok: false,
      raw: 0,
      ms: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
      error: err.message,
    });
    return [];
  }
}

// === Dedup & normalisasi ===

// Hapus parameter tracking dari URL (?utm_*, ?page, #frag) agar URL sama dianggap sama.
function normalizeUrl(raw = '') {
  try {
    const u = new URL(raw);
    u.hash = '';
    const drop = [...u.searchParams.keys()].filter(
      (k) => k.startsWith('utm_') || k === 'page' || k === 'ref'
    );
    drop.forEach((k) => u.searchParams.delete(k));
    return u.toString().replace(/\?$/, '');
  } catch {
    return raw.trim();
  }
}

// Tokenize judul untuk Jaccard similarity (kata > 2 huruf).
function tokenizeTitle(str = '') {
  return new Set(
    String(str)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

// Kemiripan judul (Jaccard). True jika >= threshold (dianggap duplikat).
function isSimilarTitle(titleA, setB, threshold = 0.62) {
  const setA = tokenizeTitle(titleA);
  if (setA.size === 0) return false;
  const intersection = [...setA].filter((x) => setB.has(x)).length;
  const union = new Set([...setA, ...setB]).size;
  return union > 0 && intersection / union >= threshold;
}

// Ambil semua berita (dengan cache memori + disk, stale-while-revalidate).
async function getNews(force = false) {
  const now = Date.now();
  const fresh =
    cache.data.length > 0 && now - cache.fetchedAt < cfg.NEWS_CACHE_MS;

  // 1) Cache masih segar → langsung sajikan.
  if (!force && fresh) {
    return {
      items: freshOnly(cache.data, now),
      cached: true,
      fetchedAt: cache.fetchedAt,
    };
  }

  // 2) Ada data lama tapi sudah basi → sajikan dulu, perbarui di belakang.
  if (!force && cache.data.length > 0) {
    void refreshNews().catch((err) =>
      console.warn('[news] refresh latar gagal:', err.message)
    );
    return {
      items: freshOnly(cache.data, now),
      cached: true,
      stale: true,
      fetchedAt: cache.fetchedAt,
    };
  }

  // 3) Tidak ada data sama sekali → tunggu hasil fetch (request pertama).
  await refreshNews();
  return { items: freshOnly(cache.data, now), cached: false, fetchedAt: cache.fetchedAt };
}

// Saringan terakhir saat menyajikan: jaring pengaman kalau proses hidup lama
// tanpa refresh sukses (semua feed down), supaya artikel kedaluwarsa tetap
// tidak tampil ke user.
function freshOnly(items, now = Date.now()) {
  const kept = items.filter((item) => isFreshEnough(item.publishedAt, now));
  return kept.length === items.length ? items : kept;
}

// Lakukan fetch + olah semua feed, lalu simpan ke memori & disk.
// Kalau gagal total, cache lama (jika ada) tetap dipertahankan.
async function refreshNews() {
  if (refreshing) return refreshing; // sudah ada refresh berjalan

  refreshing = (async () => {
    const now = Date.now();
    try {
      // allSettled: jika satu feed gagal, feed lain tetap diproses.
      const settled = await Promise.allSettled(cfg.FEEDS.map(fetchFeed));
      const flat = settled
        .filter((r) => r.status === 'fulfilled')
        .flatMap((r) => r.value);

      // Semua feed gagal & kosong → jangan timpa cache lama dengan array kosong.
      if (!flat.length) {
        console.warn('[news] semua feed kosong, cache lama dipertahankan');
        return;
      }

      // --- Lapis 1: saring umur artikel ---
      // Buang artikel kedaluwarsa / bertanggal rusak SEBELUM enrich.
      let tooOld = 0;
      let futureDated = 0;
      let badDate = 0;
      const withinAge = flat.filter((item) => {
        const ts = toTimestamp(item.publishedAt);
        if (ts === null) {
          badDate++;
          return false;
        }
        if (now - ts > cfg.NEWS_MAX_AGE_MS) {
          tooOld++;
          return false;
        }
        if (ts - now > cfg.NEWS_MAX_FUTURE_MS) {
          futureDated++;
          return false;
        }
        return true;
      });

      if (tooOld || futureDated || badDate) {
        console.log(
          `[news] saring umur: ${tooOld} kedaluwarsa, ${futureDated} tanggal masa depan, ` +
            `${badDate} tanggal invalid (dari ${flat.length} item)`
        );
      }

      // Evaluasi tiap item yang lolos saringan umur.
      const enrichedFresh = withinAge
        .map((item) => {
          const { isValidStockNews, tickers, sector, score, isMaterial } =
            evaluateStockArticle(item.title, item.summary);
          return {
            ...item,
            category: detectCategory(item.title, item.summary, isMaterial),
            url: normalizeUrl(item.url),
            tickers,
            sector,
            score,
            isMaterial,
            _valid: isValidStockNews,
          };
        })
        .filter((item) => item._valid);

      // --- Lapis 2: buang halaman rubrik/indeks topik ---
      // Syarat gabungan agar tidak salah buang artikel asli: judul berpola
      // halaman rubrik DAN tidak punya sinyal berita (tanpa ticker, skor 0).
      let sectionPages = 0;
      const articlesOnly = enrichedFresh.filter((item) => {
        const isSection =
          item.tickers.length === 0 && item.score <= 0 && looksLikeSectionPage(item.title);
        if (isSection) sectionPages++;
        return !isSection;
      });

      if (sectionPages) {
        console.log(`[news] buang ${sectionPages} halaman rubrik/indeks topik`);
      }

      // Dedup bertingkat: (1) URL sama, (2) judul sangat mirip (lintas media).
      const seenUrls = new Set();
      const seenTitleSets = [];
      const deduped = [];
      for (const item of articlesOnly) {
        if (seenUrls.has(item.url)) continue;
        const tokenSet = tokenizeTitle(item.title);
        const dupTitle = seenTitleSets.some((ts) => isSimilarTitle(item.title, ts));
        if (dupTitle) continue;
        seenUrls.add(item.url);
        seenTitleSets.push(tokenSet);
        deduped.push(item);
      }

      // Urutkan: skor tinggi dulu, lalu terbaru.
      deduped.sort(
        (a, b) => b.score - a.score || new Date(b.publishedAt) - new Date(a.publishedAt)
      );

      const items = deduped.map(({ _valid, ...rest }) => rest);
      cache = { data: items, fetchedAt: now };
      writeCache(CACHE_KEY, items); // persist ke disk untuk restart berikutnya
    } finally {
      refreshing = null;
    }
  })();

  return refreshing;
}

// Ringkasan kesehatan feed terakhir, dipakai endpoint /api/health/feeds.
function getFeedHealth() {
  const feeds = cfg.FEEDS.map((f) => {
    const st = feedStatus.get(f.url);
    return (
      st || {
        name: f.name,
        url: f.url,
        ok: null, // belum pernah dicek
        raw: 0,
        ms: null,
        checkedAt: null,
        error: null,
      }
    );
  });
  const okCount = feeds.filter((f) => f.ok === true).length;
  const failCount = feeds.filter((f) => f.ok === false).length;
  return {
    total: feeds.length,
    ok: okCount,
    failed: failCount,
    unchecked: feeds.length - okCount - failCount,
    cachedItems: cache.data.length,
    fetchedAt: cache.fetchedAt || null,
    feeds,
  };
}

module.exports = { getNews, getFeedHealth, refreshNews };
