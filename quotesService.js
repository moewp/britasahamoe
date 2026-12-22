// Service harga saham (ticker) via Yahoo Finance.
// IDX langsung di-403 (anti-bot), jadi pakai endpoint chart Yahoo:
//   - Indeks  : ^JKSE  (IHSG)
//   - Emiten  : <TICKER>.JK  (BBCA.JK, BBRI.JK, dst)
// Yahoo memberi harga sekarang + array close harian -> %perubahan
// dihitung dari (close_terakhir vs close_hari_sebelumnya).
const { QUOTES_CACHE_MS, WATCHLIST } = require('./config');
const { readCache, writeCache } = require('./cacheStore');

const CACHE_KEY = 'quotes';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const HEADERS = { 'User-Agent': UA, Accept: 'application/json' };

// Muat cache disk saat start agar ticker langsung terisi setelah restart.
const persisted = readCache(CACHE_KEY);
let cache = {
  data: persisted?.data || [],
  fetchedAt: persisted?.savedAt || 0,
  error: null,
};

function pctChange(price, prevClose) {
  if (!prevClose) return 0;
  return ((price - prevClose) / prevClose) * 100;
}

// Ambil satu ticker. Kembalikan {symbol,name,price,changePct,change,prevClose}.
// `entry` = { label, yfSymbol } dari WATCHLIST. `label` dipakai sebagai kode
// tampilan supaya IHSG tidak muncul sebagai "^JKSE".
async function fetchTicker(entry) {
  const { yfSymbol } = entry;
  const label =
    entry.label || yfSymbol.replace('.JK', '').replace(/^\^/, '');
  const url = `${BASE}${encodeURIComponent(yfSymbol)}?interval=1d&range=5d`;
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error('no result');
  const meta = result.meta || {};
  const closes = result.indicators?.quote?.[0]?.close || [];
  // Buang null, ambil harga terakhir & sebelumnya.
  const valid = closes.filter((c) => typeof c === 'number');
  const price = meta.regularMarketPrice ?? valid[valid.length - 1] ?? null;
  const prevClose = valid.length >= 2 ? valid[valid.length - 2] : null;
  const change = price != null && prevClose ? price - prevClose : 0;
  return {
    symbol: label,
    yfSymbol,
    name: meta.shortName || meta.longName || label,
    price,
    currency: meta.currency || 'IDR',
    prevClose,
    change,
    changePct: pctChange(price, prevClose),
  };
}

async function getQuotes(force = false) {
  const now = Date.now();
  const fresh =
    cache.data.length > 0 && now - cache.fetchedAt < QUOTES_CACHE_MS;

  // Cache segar → sajikan langsung.
  if (!force && fresh) {
    return { quotes: cache.data, cached: true, fetchedAt: cache.fetchedAt };
  }

  // Data lama basi → sajikan dulu, refresh di belakang (SWR).
  if (!force && cache.data.length > 0) {
    void refreshQuotes().catch((err) =>
      console.warn('[quotes] refresh latar gagal:', err.message)
    );
    return {
      quotes: cache.data,
      cached: true,
      stale: true,
      fetchedAt: cache.fetchedAt,
    };
  }

  // Belum ada data sama sekali → tunggu.
  await refreshQuotes();
  return {
    quotes: cache.data,
    cached: false,
    fetchedAt: cache.fetchedAt,
    error: cache.error,
  };
}

// Ambil semua ticker WATCHLIST, simpan ke memori + disk.
async function refreshQuotes() {
  const now = Date.now();
  const quotes = [];
  let lastError = null;
  // Ambil paralel dengan throttle ringan (chunk 4).
  for (let i = 0; i < WATCHLIST.length; i += 4) {
    const chunk = WATCHLIST.slice(i, i + 4);
    const results = await Promise.all(
      chunk.map(async (t) => {
        try {
          return await fetchTicker(t);
        } catch (e) {
          lastError = e.message;
          // Jika gagal, tetap masukkan placeholder agar UI tahu ticker-nya ada.
          return {
            symbol: t.label,
            yfSymbol: t.yfSymbol,
            name: t.label,
            price: null,
            currency: 'IDR',
            prevClose: null,
            change: 0,
            changePct: 0,
            error: true,
          };
        }
      })
    );
    quotes.push(...results);
  }

  const ok = quotes.filter((q) => !q.error).length;
  // Semua gagal → jangan timpa cache lama (mis. Yahoo sedang down).
  if (ok === 0 && cache.data.length > 0) {
    console.warn('[quotes] semua ticker gagal, cache lama dipertahankan');
    cache.error = lastError || 'Semua ticker gagal';
    return;
  }

  cache = {
    data: quotes,
    fetchedAt: now,
    error: ok === 0 ? lastError || 'Semua ticker gagal' : null,
  };
  writeCache(CACHE_KEY, quotes); // persist untuk restart berikutnya
}

module.exports = { getQuotes, refreshQuotes };
