/**
 * Lookup emiten BEI: ticker → alias nama perusahaan + sektor.
 * Dipakai newsFilter untuk auto-tagging ticker/sektor dari judul berita
 * yang hanya menyebut nama perusahaan (mis. "Bank Mandiri" → BMRI).
 *
 * Sumber GABUNGAN (Opsi B):
 *  1. `idx-tickers.js` — 959 emiten hasil generate dari data resmi BEI (IDX-IC).
 *     Isinya HANYA nama resmi panjang, mis. "astra agro lestari".
 *  2. `CURATED_ALIASES` di bawah — alias populer yang dipakai media, mis.
 *     "bca", "pgn", "ace hardware". Tidak bisa di-generate karena tidak ada
 *     di CSV BEI.
 *
 * Nama resmi saja TIDAK cukup: berita menulis "BCA", bukan "Bank Central Asia".
 * Karena itu alias kurasi digabungkan, bukan ditimpa.
 *
 * Menambah emiten baru: cukup regenerate `idx-tickers.js`
 * (node tools/generate-idx.js). Tambah alias populer di CURATED_ALIASES
 * hanya kalau emiten itu sering muncul di berita.
 */

const GENERATED = require('./idx-tickers');

// Alias populer + koreksi sektor. Kunci lowercase 4 huruf.
// `sector` di sini MENANG atas hasil generate, karena CSV BEI tidak selalu
// akurat untuk emiten yang baru pindah sektor atau salah klasifikasi.
const CURATED_ALIASES = {
  // --- Financials ---
  bbca: { names: ['bank central asia', 'bca'], sector: 'Financials' },
  bbri: { names: ['bank rakyat indonesia', 'bri'], sector: 'Financials' },
  bmri: { names: ['bank mandiri'], sector: 'Financials' },
  bbni: { names: ['bank negara indonesia', 'bni'], sector: 'Financials' },
  bris: { names: ['bank syariah indonesia', 'bsi'], sector: 'Financials' },
  bbtn: { names: ['bank tabungan negara', 'btn'], sector: 'Financials' },
  arto: { names: ['bank jago', 'jago'], sector: 'Financials' },
  admf: { names: ['adira finance', 'adira'], sector: 'Financials' },
  bjbr: { names: ['bank bjb'], sector: 'Financials' },
  bjtm: { names: ['bank jatim', 'bank pembangunan daerah jawa timur'], sector: 'Financials' },

  // --- Energy ---
  adro: { names: ['alamtri', 'adaro'], sector: 'Energy' },
  aadi: { names: ['adaro andalan', 'adaro andalan indonesia'], sector: 'Energy' },
  ptba: { names: ['bukit asam'], sector: 'Energy' },
  itmg: { names: ['indotambang', 'itaro'], sector: 'Energy' },
  pgas: { names: ['perusahaan gas negara', 'pgn'], sector: 'Energy' },
  medc: { names: ['medco energi', 'medco'], sector: 'Energy' },
  cuan: { names: ['petrindo jaya', 'petrindo'], sector: 'Energy' },
  bren: { names: ['barito renewables', 'barito renewable'], sector: 'Energy' },

  // --- Basic Materials ---
  antm: { names: ['aneka tambang', 'antam'], sector: 'Basic Materials' },
  ammn: { names: ['amman mineral', 'amman'], sector: 'Basic Materials' },
  inco: { names: ['vale indonesia', 'vale'], sector: 'Basic Materials' },
  mdka: { names: ['merdeka copper', 'merdeka copper gold'], sector: 'Basic Materials' },
  mbma: { names: ['merdeka battery', 'merdeka battery materials'], sector: 'Basic Materials' },
  smgr: { names: ['semen indonesia', 'semen gresik'], sector: 'Basic Materials' },
  intp: { names: ['indocement', 'indonesia cement'], sector: 'Basic Materials' },
  tkim: { names: ['indah kiat'], sector: 'Basic Materials' },
  inkp: { names: ['indah kiat pulp', 'indah kiat pulp paper'], sector: 'Basic Materials' },
  tpia: { names: ['trans power', 'chandra asri'], sector: 'Basic Materials' },

  // --- Industrials ---
  asii: { names: ['astra international', 'astra'], sector: 'Industrials' },
  untr: { names: ['united tractors'], sector: 'Industrials' },
  akra: { names: ['akr corporindo', 'akr'], sector: 'Industrials' },
  humi: { names: ['humpuss maritim'], sector: 'Energy' },

  // --- Infrastructures ---
  tlkm: { names: ['telkom indonesia', 'telekomunikasi indonesia', 'telkom'], sector: 'Infrastructures' },
  jsmr: { names: ['jasa marga'], sector: 'Infrastructures' },
  excl: { names: ['xl axiata', 'xl'], sector: 'Infrastructures' },
  isat: { names: ['indosat', 'indosat ooredoo'], sector: 'Infrastructures' },
  towr: { names: ['sarana menara', 'protelindo', 'menara nusantara'], sector: 'Infrastructures' },
  lpkr: { names: ['lippo karawaci'], sector: 'Properties & Real Estate' },

  // --- Consumer Non-Cyclicals ---
  icbp: { names: ['indofood cbp'], sector: 'Consumer Non-Cyclicals' },
  indf: { names: ['indofood'], sector: 'Consumer Non-Cyclicals' },
  unvr: { names: ['unilever indonesia', 'unilever'], sector: 'Consumer Non-Cyclicals' },
  ggrm: { names: ['gudang garam'], sector: 'Consumer Non-Cyclicals' },
  hmsp: { names: ['hm sampoerna', 'sampoerna'], sector: 'Consumer Non-Cyclicals' },
  klbf: { names: ['kalbe', 'kalbe farma'], sector: 'Consumer Non-Cyclicals' },
  sido: { names: ['sido muncul', 'sido'], sector: 'Healthcare' },
  myor: { names: ['mayora', 'mayora indah'], sector: 'Consumer Non-Cyclicals' },
  good: { names: ['garudafood'], sector: 'Consumer Non-Cyclicals' },
  cpin: { names: ['charoen pokphand', 'charoen'], sector: 'Consumer Non-Cyclicals', },

  // --- Consumer Cyclicals ---
  amrt: { names: ['sumber alfaria', 'alfamart'], sector: 'Consumer Cyclicals' },
  mncn: { names: ['media nusantara', 'mnc'], sector: 'Consumer Cyclicals' },
  scma: { names: ['surya citra', 'sctv'], sector: 'Consumer Cyclicals' },
  aces: { names: ['ace hardware', 'aspirasi hidup'], sector: 'Consumer Cyclicals' },
  eraa: { names: ['erajaya', 'erajaya swasembada'], sector: 'Consumer Cyclicals' },

  // --- Healthcare ---
  peha: { names: ['phapros'], sector: 'Healthcare' },
  pyfa: { names: ['pyridam', 'pyridam farma'], sector: 'Healthcare' },
  kaef: { names: ['kimia farma'], sector: 'Healthcare' },

  // --- Properties & Real Estate ---
  ctra: { names: ['ciputra', 'ciputra development'], sector: 'Properties & Real Estate' },
  pwon: { names: ['pakuwon'], sector: 'Properties & Real Estate' },
  bsde: { names: ['bumi serpong', 'bsd'], sector: 'Properties & Real Estate' },
  apln: { names: ['agung podomoro'], sector: 'Properties & Real Estate' },
  pani: { names: ['pantai indah kapuk', 'pik2', 'pik 2'], sector: 'Properties & Real Estate' },

  // --- Technology ---
  goto: { names: ['goto', 'gojek'], sector: 'Technology' },
  buka: { names: ['bukalapak'], sector: 'Technology' },
  emtk: { names: ['elang mahkota', 'elang mahkota teknologi'], sector: 'Technology' },
  dcii: { names: ['dci indonesia', 'dc indo'], sector: 'Technology' },

  // --- Financials (holding) ---
  srtg: { names: ['saratoga', 'saratoga investama'], sector: 'Financials' },

  // --- Transportation & Logistic ---
  assa: { names: ['adhi sarana', 'adhi sarana trans'], sector: 'Transportation & Logistic' },
};

// --- Gabungkan sumber generate + alias kurasi (Opsi B) ---
// Basis   : idx-tickers.js (nama resmi + sektor IDX-IC).
// Tambahan: CURATED_ALIASES → nama digabung, sektor kurasi menang.
const merged = {};

for (const [ticker, data] of Object.entries(GENERATED)) {
  merged[ticker] = {
    names: [...new Set((data.names || []).map((n) => n.toLowerCase()))],
    sector: data.sector || 'Other',
  };
}

for (const [ticker, data] of Object.entries(CURATED_ALIASES)) {
  if (!data) continue;
  if (!merged[ticker]) {
    // Emiten kurasi yang tidak ada di CSV (baru IPO / datanya belum masuk).
    merged[ticker] = { names: [], sector: data.sector || 'Other' };
  }
  const names = new Set(merged[ticker].names);
  for (const n of data.names) names.add(n.toLowerCase());
  merged[ticker].names = [...names].sort();
  if (data.sector) merged[ticker].sector = data.sector;
}

module.exports = merged;
