// ===== State =====
const state = {
  news: [],
  quotes: [],
  cat: 'Semua',
  src: 'Semua',
  q: '',            // kata kunci pencarian
  ticker: null,     // filter ticker terpilih (dari klik badge)
  materialOnly: false,
  sortNewestFirst: false,
  theme: localStorage.getItem('theme') || null,
};

const $ = (s) => document.querySelector(s);
const tickerTrack = $('#tickerTrack');
const feed = $('#feed');
const feedStatus = $('#feedStatus');

// ===== Tema (localStorage + preferensi sistem) =====
function applyTheme() {
  let t = state.theme;
  if (!t) {
    t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', t);
  const icon = $('#themeToggle').querySelector('.theme-toggle__icon');
  icon.src = t === 'dark' ? '/assets/brightness.png' : '/assets/dark-mode.png';
  icon.alt = t === 'dark' ? 'Bright mode' : 'Dark mode';
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  state.theme = next;
  localStorage.setItem('theme', next);
  applyTheme();
}

// ===== Waktu relatif =====
function timeAgo(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const diff = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diff < 60) return 'baru saja';
  const m = Math.floor(diff / 60);
  if (m < 60) return `${m}m lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}j lalu`;
  const day = Math.floor(h / 24);
  if (day < 7) return `${day}h lalu`;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

// Apakah berita dianggap "BARU" (< 30 menit)
function isNew(iso) {
  const d = new Date(iso);
  return Date.now() - d.getTime() < 30 * 60 * 1000;
}

// Format harga rupiah
function fmtPrice(p) {
  if (p == null) return 'N/A';
  return p.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

// ===== Fetch & render ticker =====
async function loadQuotes() {
  try {
    const res = await fetch('/api/quotes');
    const data = await res.json();
    if (data.quotes) {
      state.quotes = data.quotes;
      renderTicker();
    }
  } catch (e) {
    tickerTrack.innerHTML =
      '<span class="ticker__loading">Gagal memuat harga</span>';
  }
}

function renderTicker() {
  if (!state.quotes.length) return;
  // Duplikasi track agar animasi scroll mulus (2x isi).
  const items = [...state.quotes, ...state.quotes];
  tickerTrack.innerHTML = items
    .map((q) => {
      const up = q.changePct > 0;
      const down = q.changePct < 0;
      const cls = up ? 'up' : down ? 'down' : 'flat';
      const arrow = up ? '▲' : down ? '▼' : '–';
      const pct = `${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}%`;
      return `<span class="quote quote--${cls}">
        <span class="quote__sym">${q.symbol}</span>
        <span class="quote__price">${fmtPrice(q.price)}</span>
        <span class="quote__chg">${arrow} ${pct}</span>
      </span>`;
    })
    .join('');
}


// ===== Fetch & render berita =====
async function loadNews() {
  showSkeletons();
  try {
    const res = await fetch('/api/news');
    const data = await res.json();
    state.news = data.items || [];
    if (!state.news.length) {
      feedStatus.hidden = false;
      feedStatus.textContent = 'Belum ada berita saham.';
      renderSources(); // tetap render chip "Semua" minimal
      return;
    }
    renderSources(); // bangun tab sumber sesuai data nyata
    renderNews();
  } catch (e) {
    feedStatus.hidden = false;
    feedStatus.textContent = 'Gagal memuat berita. Coba muat ulang.';
  }
}

function showSkeletons() {
  feedStatus.hidden = true;
  const skel = Array(5)
    .fill('')
    .map(
      () =>
        `<div class="skeleton">
          <div class="skeleton__line" style="width:40%"></div>
          <div class="skeleton__line"></div>
          <div class="skeleton__line" style="width:80%"></div>
        </div>`
    )
    .join('');
  feed.querySelectorAll('.card, .skeleton').forEach((el) => el.remove());
  feedStatus.insertAdjacentHTML('afterend', skel);
}

function filteredNews() {
  const q = state.q.trim().toLowerCase();
  const list = state.news.filter((n) => {
    const catOk = state.cat === 'Semua' || n.category === state.cat;
    const srcOk = state.src === 'Semua' || n.source === state.src;
    if (!catOk || !srcOk) return false;
    if (state.materialOnly && !n.isMaterial) return false;
    if (state.ticker) {
      const tickers = n.tickers || [];
      if (!tickers.includes(state.ticker)) return false;
    }
    if (q) {
      // Cocokkan judul, ringkasan, ticker, dan sektor.
      const haystack = [
        n.title,
        n.summary,
        n.sector || '',
        (n.tickers || []).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
  list.sort((a, b) => {
    const timeA = new Date(a.publishedAt).getTime();
    const timeB = new Date(b.publishedAt).getTime();
    const validA = Number.isFinite(timeA);
    const validB = Number.isFinite(timeB);
    if (!validA || !validB) return validA === validB ? 0 : validA ? -1 : 1;
    return state.sortNewestFirst ? timeB - timeA : timeA - timeB;
  });
  return list;
}

function toggleNewsSort() {
  state.sortNewestFirst = !state.sortNewestFirst;
  const button = $('#timeSortToggle');
  const icon = button.querySelector('.theme-toggle__icon');
  const label = state.sortNewestFirst
    ? 'Urutkan berita: terlama dahulu'
    : 'Urutkan berita: terbaru dahulu';
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
  button.setAttribute('aria-pressed', String(state.sortNewestFirst));
  icon.src = state.sortNewestFirst ? '/assets/history.png' : '/assets/24-hours.png';
  icon.alt = label;
  renderNews();
}

// Render baris filter aktif (ticker) + tombol clear.
function renderActiveFilters() {
  const box = $('#activeFilters');
  if (!box) return;
  if (!state.ticker) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.hidden = false;
  box.innerHTML = `<span class="filterbar__label">Filter emiten:</span>
    <span class="filterbar__tag">${esc(state.ticker)}
      <button class="filterbar__clear" id="clearTicker" aria-label="Hapus filter emiten">✕</button>
    </span>`;
}

function renderNews() {
  feed.querySelectorAll('.card, .skeleton').forEach((el) => el.remove());
  renderActiveFilters();
  const list = filteredNews();
  if (!list.length) {
    feedStatus.hidden = false;
    feedStatus.textContent = state.q
      ? `Tidak ada berita untuk "${state.q}".`
      : 'Tidak ada berita pada filter ini.';
    return;
  }
  feedStatus.hidden = true;
  const html = list
    .map((n) => {
      const badges = [];
      if (isNew(n.publishedAt))
        badges.push('<span class="badge badge--new">Baru</span>');
      badges.push(`<span class="badge badge--cat">${n.category}</span>`);
      // Badge ticker emiten terdeteksi (maks 3 agar tak sesak). Bisa diklik
      // untuk memfilter berita emiten tsb.
      (n.tickers || []).slice(0, 3).forEach((t) =>
        badges.push(
          `<button class="badge badge--ticker badge--btn" data-ticker="${esc(t)}" title="Filter berita ${esc(t)}">${esc(t)}</button>`
        )
      );
      // Badge sektor & "Material" (katalis keras).
      if (n.sector)
        badges.push(`<span class="badge badge--sector">${n.sector}</span>`);
      if (n.isMaterial)
        badges.push('<span class="badge badge--material">Material</span>');
      return `<article class="card" data-url="${n.url}" data-title="${esc(n.title)}"
        data-summary="${esc(n.summary)}" data-source="${n.source}"
        data-time="${n.publishedAt}" data-score="${n.score ?? 0}"
        data-tickers="${esc((n.tickers || []).join(', '))}"
        data-sector="${esc(n.sector || '')}">
        <div class="card__top">
          ${badges.join('')}
          <span class="badge badge--src">${n.source}</span>
          <span class="card__time">${timeAgo(n.publishedAt)}</span>
        </div>
        <h2 class="card__title">${esc(n.title)}</h2>
        ${n.summary ? `<p class="card__summary">${esc(n.summary)}</p>` : ''}
      </article>`;
    })
    .join('');
  feedStatus.insertAdjacentHTML('afterend', html);
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ===== Render tab sumber (dinamis dari data berita) =====
function renderSources() {
  const box = $('#sourceTabs');
  // Kumpulkan sumber unik dari berita, urutkan abjad, dengan jumlah artikel.
  const counts = new Map();
  state.news.forEach((n) => {
    if (n.source) counts.set(n.source, (counts.get(n.source) || 0) + 1);
  });
  const sources = [...counts.keys()].sort((a, b) =>
    a.localeCompare(b, 'id')
  );
  // Bangun chip: tombol "Semua" di depan + satu chip per sumber.
  // Event klik tetap ditangani listener delegasi di bawah (tak perlu bind ulang).
  // Tampilkan chip sumber yang tersedia di konfigurasi meski saat ini belum
  // ada artikel lolos filter dari sumber tersebut. Chip kosong dibuat disabled.
  const configuredSources = [
    'Bloomberg Technoz',
    'Kompas Money',
    'Investor.id',
    'InvestorTrust',
    'TradingView',
  ];
  const allSources = [...new Set([...sources, ...configuredSources])].sort((a, b) =>
    a.localeCompare(b, 'id')
  );
  const chips = [{ src: 'Semua', label: 'Semua', disabled: false }].concat(
    allSources.map((s) => ({ src: s, label: s, disabled: !counts.has(s) }))
  );
  box.innerHTML = chips
    .map(
      (c) =>
        `<button class="chip${c.src === state.src ? ' is-active' : ''}" ` +
        `data-src="${esc(c.src)}" ${c.disabled ? 'disabled' : ''} ` +
        `aria-label="${esc(c.label)}${c.disabled ? ', belum ada berita' : ''}" ` +
        `title="${c.disabled ? 'Belum ada berita dari sumber ini' : ''}">${esc(c.label)}</button>`
    )
    .join('');
}

// ===== Detail view =====
function openDetail(card) {
  $('#detailSource').textContent = card.dataset.source;
  $('#detailTitle').textContent = card.dataset.title;
  const ticker = card.dataset.tickers || '';
  const sector = card.dataset.sector || '';
  const meta = [timeAgo(card.dataset.time)];
  if (sector) meta.push(sector);
  if (ticker) meta.push(ticker);
  $('#detailMeta').textContent = meta.join(' · ');
  $('#detailSummary').textContent = card.dataset.summary || '—';
  const link = $('#detailLink');
  if (card.dataset.url) {
    link.href = card.dataset.url;
    link.hidden = false;
  } else {
    link.hidden = true;
  }
  $('#detail').hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeDetail() {
  $('#detail').hidden = true;
  document.body.style.overflow = '';
}

// ===== Events =====
document.addEventListener('DOMContentLoaded', () => {
  $('#themeToggle').addEventListener('click', toggleTheme);
  $('#timeSortToggle').addEventListener('click', toggleNewsSort);
  const brandLogo = $('#brandLogo');
  const hardReload = () => window.location.reload();
  brandLogo?.addEventListener('click', hardReload);
  brandLogo?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      hardReload();
    }
  });
  $('#infoToggle')?.addEventListener('click', openInfo);
  $('#infoClose')?.addEventListener('click', closeInfo);
  $('#infoSheet')?.addEventListener('click', (e) => {
    if (e.target.id === 'infoSheet') closeInfo();
  });

  $('#categoryTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    $('#categoryTabs')
      .querySelectorAll('.tab')
      .forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    state.cat = btn.dataset.cat;
    renderNews();
  });

  $('#sourceTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    $('#sourceTabs')
      .querySelectorAll('.chip')
      .forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    state.src = btn.dataset.src;
    renderNews();
  });

  feed.addEventListener('click', (e) => {
    // Klik badge ticker → filter emiten (jangan buka detail).
    const tBtn = e.target.closest('[data-ticker]');
    if (tBtn) {
      e.stopPropagation();
      state.ticker = tBtn.dataset.ticker;
      renderNews();
      return;
    }
    const card = e.target.closest('.card');
    if (card) openDetail(card);
  });

  // Hapus filter emiten (delegasi karena tombol dirender ulang).
  $('#activeFilters')?.addEventListener('click', (e) => {
    if (e.target.closest('#clearTicker')) {
      state.ticker = null;
      renderNews();
    }
  });

  // Pencarian (debounce ringan supaya tidak render tiap ketukan).
  let searchTimer = null;
  $('#searchInput')?.addEventListener('input', (e) => {
    const val = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = val;
      renderNews();
    }, 180);
  });

  // Toggle "hanya Material".
  $('#materialToggle')?.addEventListener('click', (e) => {
    state.materialOnly = !state.materialOnly;
    e.currentTarget.setAttribute('aria-pressed', String(state.materialOnly));
    renderNews();
  });

  $('#detailClose').addEventListener('click', closeDetail);
  $('#detail').addEventListener('click', (e) => {
    if (e.target.id === 'detail') closeDetail();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#detail').hidden) closeDetail();
    if (e.key === 'Escape' && !$('#infoSheet').hidden) closeInfo();
  });

  // ===== Init =====
  applyTheme();
  loadQuotes();
  loadNews();
});
// Refresh harga tiap 60 dtk, berita tiap 5 mnt.
setInterval(loadQuotes, 60 * 1000);
setInterval(loadNews, 5 * 60 * 1000);

function openInfo() {
  $('#infoSheet').hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeInfo() {
  $('#infoSheet').hidden = true;
  document.body.style.overflow = '';
}
