const express = require('express');
const path = require('path');
const newsService = require('./newsService');

const app = express();
const PORT = process.env.PORT || 3000;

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
  console.log('  britamoe berjalan');
  console.log(`  Dashboard : http://localhost:${PORT}`);
  console.log(`  API news  : http://localhost:${PORT}/api/news`);
  console.log('=========================================');
});
