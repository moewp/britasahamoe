const express = require('express');
const path = require('path');
const crypto = require('crypto');
const newsService = require('./newsService');

const app = express();
const PORT = process.env.PORT || 3000;

// === Kunci refresh paksa ===
//
// Tanpa ini, siapa pun yang tahu URL bisa memicu fetch ke 18 media + Yahoo
// berulang kali, dan IP server yang kena blokir di sisi upstream — bukan IP
// penyerang. Karena itu default-nya TERTUTUP: kalau REFRESH_TOKEN kosong,
// semua jalur refresh paksa ditolak. Baca biasa (/api/news tanpa ?refresh)
// tetap jalan dan tetap memakai cache + stale-while-revalidate.
const REFRESH_TOKEN = process.env.REFRESH_TOKEN || '';

// Perbandingan constant-time supaya panjang/isi token tidak bisa ditebak
// lewat selisih waktu respons.
function tokenMatches(candidate) {
  if (!REFRESH_TOKEN || typeof candidate !== 'string' || candidate === '') {
    return false;
  }
  const given = Buffer.from(candidate, 'utf8');
  const expected = Buffer.from(REFRESH_TOKEN, 'utf8');
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(given, expected);
}

function refreshTokenFrom(req) {
  const auth = req.get('authorization');
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return req.get('x-refresh-token') || '';
}

// Dipakai route baca: ?refresh=1 hanya dihormati kalau token valid.
function forcedRefreshDenied(req) {
  if (tokenMatches(refreshTokenFrom(req))) return false;
  return REFRESH_TOKEN
    ? 'Token refresh tidak valid'
    : 'Refresh manual tidak aktif (REFRESH_TOKEN belum di-set di server)';
}

// Static frontend
app.use(express.static(path.join(__dirname, 'public')));

// Static assets (logo, ikon, dsb.) di-serve dari folder /assets
app.use('/assets', express.static(path.join(__dirname, 'assets')));

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Berita saham
app.get('/api/news', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    if (force) {
      const denied = forcedRefreshDenied(req);
      if (denied) return res.status(403).json({ error: denied });
    }
    const { items, cached, stale, fetchedAt } = await newsService.getNews(force);
    res.json({
      count: items.length,
      cached,
      stale: Boolean(stale),
      fetchedAt,
      items,
    });
  } catch (err) {
    console.error('[api/news] error:', err.message);
    res.status(500).json({ error: 'Gagal mengambil berita' });
  }
});

// Placeholder harga -> diganti scraping Yahoo Finance (Fase 2)
const quotesService = require('./quotesService');

app.get('/api/quotes', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    if (force) {
      const denied = forcedRefreshDenied(req);
      if (denied) return res.status(403).json({ error: denied });
    }
    const { quotes, cached, stale, fetchedAt, error } = await quotesService.getQuotes(force);
    res.json({ quotes, cached, stale: Boolean(stale), fetchedAt, error });
  } catch (err) {
    console.error('[api/quotes] error:', err.message);
    res.status(500).json({ error: 'Gagal mengambil harga saham', quotes: [] });
  }
});

// Kesehatan feed berita (untuk monitoring: feed mana yang mati).
app.get('/api/health/feeds', (req, res) => {
  try {
    res.json(newsService.getFeedHealth());
  } catch (err) {
    console.error('[api/health/feeds] error:', err.message);
    res.status(500).json({ error: 'Gagal membaca status feed' });
  }
});

// Trigger refresh berita manual (berguna untuk cron / warmup deploy).
app.post('/api/news/refresh', async (req, res) => {
  if (!REFRESH_TOKEN) {
    return res.status(503).json({
      ok: false,
      error: 'Refresh manual tidak aktif (REFRESH_TOKEN belum di-set di server)',
    });
  }
  if (!tokenMatches(refreshTokenFrom(req))) {
    return res.status(401).json({ ok: false, error: 'Token refresh tidak valid' });
  }
  try {
    await newsService.refreshNews();
    const health = newsService.getFeedHealth();
    res.json({ ok: true, count: health.cachedItems, ok_feeds: health.ok, failed_feeds: health.failed });
  } catch (err) {
    console.error('[api/news/refresh] error:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(PORT, () => {
  console.log('=========================================');
  console.log('  britasahamoe berjalan');
  console.log(`  Dashboard : http://localhost:${PORT}`);
  console.log(`  API news  : http://localhost:${PORT}/api/news`);
  console.log(
    REFRESH_TOKEN
      ? '  Refresh   : aktif (butuh REFRESH_TOKEN)'
      : '  Refresh   : tertutup (REFRESH_TOKEN belum di-set)'
  );
  console.log('=========================================');
});
