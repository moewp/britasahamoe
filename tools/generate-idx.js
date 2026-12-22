// generate-idx.js
//
// Membangun `idx-tickers.js` dari data resmi BEI (file IDX-IC, yang sudah
// memuat Kode Saham + Sektor sekaligus). Dipakai newsIssuers.js sebagai
// sumber utama; alias kurasi manual tetap dipertahankan di file itu.
//
// Jalankan: node tools/generate-idx.js
// Tidak butuh dependency tambahan — CSV di-parse manual (RFC 4180 minimal),
// karena kolom "Subsektor" dan "Index" berisi koma di dalam tanda kutip.
//
// Perbarui sebulan sekali: unduh ulang IDX-IC dari idx.co.id → Data Pasar →
// Daftar Saham per Sektor, taruh di data/, lalu jalankan ulang.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// CSV sumber sengaja di `data/`, bukan `assets/`: server.js memount `assets/`
// ke HTTP publik, sementara file 220 KB ini input build dan tidak perlu bisa
// diunduh siapa pun.
const SRC = path.join(ROOT, 'data', 'IDX-IC-14Des2026.csv');
const OUT = path.join(ROOT, 'idx-tickers.js');

/**
 * Parser satu baris CSV dengan dukungan tanda kutip ganda (RFC 4180).
 * Tanpa ini, split(',') akan memecah "Oil, Gas & Coal" jadi dua kolom dan
 * seluruh kolom setelahnya bergeser.
 */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++; // kutip ter-escape ("" → ")
      } else if (c === '"') {
        inQuotes = false;
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

// Normalisasi nama sektor ke 12 sektor resmi IDX-IC.
// Dua nilai di dataset tidak sesuai standar dan dipetakan manual:
//   - "CONSUMER GOODS INDUSTRY" (format JASICA lama) → Consumer Non-Cyclicals
//   - "No Sector" (ditandai tanpa sektor oleh BEI)   → Other
const SECTOR_ALIASES = {
  'consumer goods industry': 'Consumer Non-Cyclicals',
  'no sector': 'Other',
  '': 'Other',
};

function normalizeSector(raw) {
  const v = String(raw || '').trim();
  const alias = SECTOR_ALIASES[v.toLowerCase()];
  return alias || v;
}

// Buang "Tbk." di akhir dan rapikan spasi. Dataset ini tidak memakai prefix
// "PT ", jadi tidak perlu menghapusnya.
function cleanName(raw) {
  return String(raw || '')
    .replace(/\s*Tbk\.?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const csv = fs.readFileSync(SRC, 'utf8');
const lines = csv.split(/\r?\n/).filter((l) => l.trim() !== '');
const header = parseCsvLine(lines[0]);

const iKode = header.indexOf('Kode Saham');
const iNama = header.indexOf('Nama Perusahaan');
const iSektor = header.indexOf('Sektor');

if (iKode < 0 || iNama < 0 || iSektor < 0) {
  console.error('Header tidak sesuai. Kolom ditemukan:', header);
  process.exit(1);
}

const result = {};
const stats = { total: 0, dipakai: 0, kodeInvalid: [], sektorUnknown: new Set() };

for (const line of lines.slice(1)) {
  stats.total++;
  const row = parseCsvLine(line);
  const kode = (row[iKode] || '').toLowerCase();
  const nama = cleanName(row[iNama]);

  // BEI selalu memakai kode 4 huruf. Kode lain (mis. "GOTOM" yang 5 huruf)
  // adalah artefak data dan dibuang: tidak akan pernah match judul berita.
  if (!/^[a-z]{4}$/.test(kode)) {
    stats.kodeInvalid.push(`${kode || '(kosong)'} → ${row[iNama]}`);
    continue;
  }
  if (!nama) continue;

  const sector = normalizeSector(row[iSektor]);
  if (!sector || sector === 'Other') stats.sektorUnknown.add(row[iKode]);

  result[kode] = { names: [nama], sector };
  stats.dipakai++;
}

// Urutkan kunci agar diff antar-generate mudah dibaca.
const sorted = {};
for (const k of Object.keys(result).sort()) sorted[k] = result[k];

const today = new Date().toISOString().slice(0, 10);
const out = `/**
 * AUTO-GENERATED — jangan edit manual.
 *
 * Sumber: data/IDX-IC-14Des2026.csv (data resmi BEI / IDX-IC).
 * Dibuat : ${today}
 * Isi    : ${stats.dipakai} emiten, kode lowercase → { names: [nama resmi], sector }.
 *
 * Regenerate: node tools/generate-idx.js
 * File ini hanya nama resmi. Alias populer (mis. "bca", "pgn", "ace hardware")
 * ada di newsIssuers.js yang menggabungkan file ini dengan kurasi manual.
 */
module.exports = ${JSON.stringify(sorted, null, 2)};
`;

fs.writeFileSync(OUT, out, 'utf8');

console.log(`Selesai: ${stats.dipakai}/${stats.total} emiten → idx-tickers.js`);
if (stats.kodeInvalid.length) {
  console.log(`Dibuang ${stats.kodeInvalid.length} kode tidak valid:`);
  stats.kodeInvalid.forEach((k) => console.log('  -', k));
}
if (stats.sektorUnknown.size) {
  console.log(`Sektor "Other" (${stats.sektorUnknown.size} emiten):`, [...stats.sektorUnknown].join(', '));
}

const perSector = Object.values(sorted).reduce((a, v) => {
  a[v.sector] = (a[v.sector] || 0) + 1;
  return a;
}, {});
console.log('\nDistribusi sektor:');
Object.entries(perSector)
  .sort((a, b) => b[1] - a[1])
  .forEach(([k, n]) => console.log(`  ${String(n).padStart(4)}  ${k}`));
