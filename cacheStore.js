/**
 * Cache disk sederhana untuk data API (berita & quotes).
 * Tujuan: setelah server restart, data terakhir tetap tampil instan
 * (stale-while-revalidate) alih-alih layar kosong menunggu 18 feed selesai.
 *
 * File JSON ditulis ke <dir>/<name>.json. Semua error I/O diabaikan
 * supaya kegagalan disk tidak pernah membuat API ikut gagal.
 */
const fs = require('fs');
const path = require('path');

// Default: folder .cache di root project (di luar /public, tidak di-serve).
const CACHE_DIR = process.env.CACHE_DIR || path.join(__dirname, '.cache');

function ensureDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function fileFor(name) {
  return path.join(CACHE_DIR, `${name}.json`);
}

/**
 * Baca cache disk.
 * @param {string} name
 * @returns {{data:any, savedAt:number}|null}
 */
function readCache(name) {
  try {
    const raw = fs.readFileSync(fileFor(name), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return null;
    return { data: parsed.data, savedAt: parsed.savedAt || 0 };
  } catch {
    return null;
  }
}

/**
 * Tulis cache disk (sinkron & best-effort; payload kecil jadi aman).
 * @param {string} name
 * @param {any} data
 */
function writeCache(name, data) {
  try {
    ensureDir();
    fs.writeFileSync(
      fileFor(name),
      JSON.stringify({ savedAt: Date.now(), data }),
      'utf8'
    );
  } catch (err) {
    console.warn(`[cache] gagal simpan ${name}: ${err.message}`);
  }
}

module.exports = { readCache, writeCache, CACHE_DIR };
