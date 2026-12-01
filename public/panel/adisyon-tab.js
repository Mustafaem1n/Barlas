// Adisyon sekmesi: masalar, masa detayı, arama kutulu ürün seçici.
// İşlemler sıraya konup tek tek sunucuya gider; ekranda hemen (iyimser) görünür.
import { api, el, setStatus, setTabBadge, setTabAlert, activeTab, session } from './core.js';
import { menuState } from './menu-state.js';
import { fold, matches } from '../shared/search.mjs';
import { createQueue } from '../shared/queue.mjs';
import {
  addItem, changeQty, removeLine, moveTable, tableTotal, tableIds, tableLabel, businessDayOf, openTablesSummary,
  repriceOne, lineName, groupLines, PRICE_MAX,
} from '../shared/tabs-logic.mjs';
import { renderPaidView } from './paid-view.js';
import { renderPlanView, renderPlanEditor } from './floorplan-view.js';
import { normalizePlan, reconcile } from '../shared/floorplan.mjs';

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const fmtKurus = (k) => money.format(k / 100);
const fmtTime = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });

let root;
let banner;
let syncEl;
let body;
let toastEl;

let server = { open: {}, settings: { salon: 20, garden: 0 }, businessDay: '' };
let loaded = false;
let products = []; // [{ id, name, price, category }]
let productIndex = new Map();
let view = 'tables'; // tables | table | close | move | paid
let current = null; // açık masa kimliği
let picker = null; // { search, list, refresh }
let noMenu = false; // menü hiç kaydedilmemiş

// Kuş bakışı plan
const MODE_KEY = 'barlas_tables_view';
let tablesMode = (() => { try { return localStorage.getItem(MODE_KEY) === 'plan' ? 'plan' : 'list'; } catch { return 'list'; } })();
let planData = null; // { plan, saved }
let planDraft = null; // düzenlenen kopya
let planDirty = false;

let planLoading = false;
let planError = false;

async function loadPlan() {
  if (planLoading) return; // aynı anda tek istek
  planLoading = true;
  try {
    const data = await api('GET', '/api/floorplan');
    planData = { plan: normalizePlan(data.plan), saved: data.saved };
    planError = false;
  } catch (err) {
    if (err.message === 'unauthorized') return;
    planError = true; // plan gelmezse masalar liste olarak gösterilir
  } finally {
    planLoading = false;
  }
  if (view === 'tables') render();
}

// ---------- sunucu + kuyruk ----------

// Gönderilmemiş işlemler tarayıcıda saklanır: sayfa kapanıp açılsa da kaybolmaz.
const QUEUE_KEY = 'barlas_tabs_queue';
function savedOps() {
  try {
    const list = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((o) => o && typeof o.op === 'string') : [];
  } catch {
    return [];
  }
}

const newOpId = () => (crypto.randomUUID ? crypto.randomUUID() : `op-${Date.now()}-${Math.random().toString(16).slice(2)}`);

const queue = createQueue({
  initial: savedOps(),
  send: (op) => api('POST', '/api/tabs', op),
  onChange: (items) => {
    try {
      if (items.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
      else localStorage.removeItem(QUEUE_KEY);
    } catch { /* gizli sekme vb. */ }
    updateSync();
  },
  onState: (state, remaining) => {
    server.open = state.open;
    // Masa detayında arama kutusu ve liste yerinde kalsın; yalnızca satırlar güncellenir.
    if (view === 'table' && picker) renderLight();
    else if (!remaining) render();
    else renderLight();
  },
  onError: (message) => { showBanner(message); updateSync(); },
  onPause: () => showBanner(null),
  onReject: (op, message, remaining) => {
    showNotice(`${describe(op)} yapılamadı: ${message}`);
    if (!remaining) loadState(); // ekranı sunucudaki gerçek duruma getir
    else renderLight();
  },
});

function describe(op) {
  const where = op.table ? tableLabel(op.table) : op.from ? tableLabel(op.from) : '';
  const item = op.itemId && productIndex.get(op.itemId);
  if (op.op === 'add') return `${where}: ${item ? item.name : 'ürün'} ekleme`;
  if (op.op === 'pay') return `${where} kapatma`;
  if (op.op === 'move') return `${where} taşıma`;
  if (op.op === 'reopen') return 'Geri alma';
  if (op.op === 'price') return `${where} fiyat değişikliği`;
  return `${where} değişikliği`;
}

// Kuyrukta bekleyen işlemler sunucu durumuna yerelde uygulanır (ekranda anında görünsün).
function display() {
  let open = server.open;
  for (const op of queue.ops()) {
    try {
      if (op.op === 'add') {
        const item = productIndex.get(op.itemId);
        if (item) open = addItem(open, op.table, item, 1, new Date().toISOString());
      } else if (op.op === 'qty') open = changeQty(open, op.table, op.key, op.delta);
      else if (op.op === 'price') open = repriceOne(open, op.table, op.key, op.delta, op.count || 1);
      else if (op.op === 'remove') open = removeLine(open, op.table, op.key);
      else if (op.op === 'move') open = moveTable(open, op.from, op.to);
      else if (op.op === 'pay') { open = { ...open }; delete open[op.table]; }
    } catch { /* sunucu karar verir */ }
  }
  return open;
}

function push(op) {
  queue.push({ ...op, opId: newOpId() });
  updateSync();
  renderLight();
}

// Başka sekmedeyken Adisyon sekmesi ışıklanır ve altından açık masaları gösteren bir fiş çıkar.
const RECEIPT_MAX = 5;
const RECEIPT_KEY = 'barlas_receipt_collapsed';
let receiptEl = null; // dış kap (konumlanan)
let paperEl = null; // fişin kendisi (dokununca Adisyon'a gider)
let toggleEl = null; // gizle / göster sapı
let receiptKey = '';
let collapsed = (() => { try { return localStorage.getItem(RECEIPT_KEY) === '1'; } catch { return false; } })();

function placeReceipt() {
  const btn = document.getElementById('tabbtn-adisyon');
  const bar = document.querySelector('.admin-bar');
  if (!receiptEl || receiptEl.hidden || !btn || !bar) return;
  const b = btn.getBoundingClientRect();
  const r = bar.getBoundingClientRect();
  receiptEl.style.left = `${Math.max(8, b.left - r.left + b.width / 2 - receiptEl.offsetWidth / 2)}px`;
  receiptEl.style.top = `${b.bottom - r.top - 1}px`;
}

function setCollapsed(on) {
  collapsed = on;
  try { localStorage.setItem(RECEIPT_KEY, on ? '1' : '0'); } catch { /* yok say */ }
  receiptKey = ''; // yeniden çiz
  updateTabIndicator();
}

function ensureReceipt() {
  if (receiptEl) return receiptEl;
  const bar = document.querySelector('.admin-bar');
  if (!bar) return null;
  paperEl = el('button', {
    type: 'button',
    class: 'receipt',
    onclick: () => document.getElementById('tabbtn-adisyon')?.click(),
  });
  toggleEl = el('button', {
    type: 'button',
    class: 'receipt-toggle',
    onclick: (e) => { e.stopPropagation(); setCollapsed(!collapsed); },
  });
  receiptEl = el('div', { class: 'receipt-wrap', hidden: true }, [paperEl, toggleEl]);
  bar.append(receiptEl);
  window.addEventListener('resize', placeReceipt);
  document.getElementById('tabs')?.addEventListener('scroll', placeReceipt, { passive: true });
  return receiptEl;
}

function updateTabIndicator() {
  const sum = openTablesSummary(display());
  const away = activeTab()?.id !== 'adisyon';
  const show = away && sum.count > 0;
  setTabBadge('adisyon', '');
  setTabAlert('adisyon', show, sum.full);
  const rc = ensureReceipt();
  if (!rc) return;
  if (!show) {
    rc.hidden = true;
    receiptKey = '';
    return;
  }
  const key = JSON.stringify([sum.items, sum.total, collapsed]);
  const wasHidden = rc.hidden;
  if (key !== receiptKey) {
    receiptKey = key;
    const shown = sum.items.slice(0, RECEIPT_MAX);
    paperEl.setAttribute('aria-label', `${sum.full}. Toplam ${fmtKurus(sum.total)}. Adisyon'a git`);
    paperEl.replaceChildren(...[
      el('span', { class: 'rc-title', text: 'Açık masalar' }),
      ...shown.map((it) => el('span', { class: 'rc-line' }, [
        el('span', { text: it.label }),
        el('span', { class: 'rc-dots' }),
        el('span', { text: fmtKurus(it.total) }),
      ])),
      sum.count > RECEIPT_MAX ? el('span', { class: 'rc-more', text: `+${sum.count - RECEIPT_MAX} masa daha` }) : null,
      el('span', { class: 'rc-total' }, [el('span', { text: 'Toplam' }), el('span', { text: fmtKurus(sum.total) })]),
    ].filter(Boolean)); // boş satır (null) metin olarak eklenmesin
    paperEl.hidden = collapsed;
    rc.classList.toggle('collapsed', collapsed);
    toggleEl.textContent = collapsed ? `🧾 ${sum.count} masa ▾` : '▴ Gizle';
    toggleEl.setAttribute('aria-expanded', String(!collapsed));
    toggleEl.setAttribute('aria-label', collapsed ? 'Açık masalar fişini göster' : 'Fişi gizle');
  }
  rc.hidden = false;
  if (wasHidden && !collapsed) {
    paperEl.classList.remove('printing');
    void paperEl.offsetWidth; // animasyonu yeniden başlat
    paperEl.classList.add('printing');
  }
  placeReceipt();
}

// Kasadaki kişi her işlemin kaydedildiğini görsün.
function updateSync() {
  updateTabIndicator();
  if (!syncEl) return;
  const n = queue.pending();
  root.dataset.pending = String(n);
  syncEl.className = `ad-sync${n ? ' busy' : ' ok'}`;
  syncEl.textContent = n ? `Kaydediliyor… (${n})` : 'Kaydedildi ✓';
}

let loadError = null; // masalar yüklenemediyse mesaj
let retryTimer = null;

async function loadState() {
  try {
    const data = await api('GET', '/api/tabs');
    loadError = null;
    clearTimeout(retryTimer);
    // Bekleyen işlem varken açık masalar üzerine yazılmaz (kuyruk yanıtları zaten güncel durumu getirir);
    // masa ayarları ve iş günü her zaman alınır.
    server = queue.pending() ? { ...data, open: server.open } : data;
    loaded = true;
    if (view === 'table' && picker) renderLight();
    else render();
  } catch (err) {
    if (err.message === 'unauthorized') return;
    setStatus(err.message, 'error');
    // "Yükleniyor…"da takılı kalma: hatayı göster ve kısa süre sonra kendiliğinden tekrar dene.
    if (!loaded) {
      loadError = err.message;
      render();
      clearTimeout(retryTimer);
      retryTimer = setTimeout(loadState, 10_000);
    }
  }
}

async function loadProducts() {
  try {
    const res = await fetch('/api/menu', { cache: 'no-store' });
    const data = res.ok ? await res.json() : {};
    const menu = data.menu;
    products = [];
    for (const cat of (menu && menu.categories) || []) {
      for (const item of cat.items || []) {
        if (item.available === false) continue;
        products.push({ id: item.id, name: item.name, price: item.price, category: cat.name, folded: fold(`${item.name} ${cat.name}`) });
      }
    }
    productIndex = new Map(products.map((p) => [p.id, p]));
    noMenu = !menu;
    if (picker) picker.refresh();
  } catch { /* sonra tekrar denenir */ }
}

// ---------- yardımcı arayüz ----------

let noticeEl;
function showNotice(text) {
  noticeEl.replaceChildren(
    el('span', { text }),
    el('button', { type: 'button', class: 'icon-btn', text: '✕', 'aria-label': 'Kapat', onclick: () => { noticeEl.hidden = true; } }),
  );
  noticeEl.hidden = false;
}

function showBanner(message) {
  if (!banner) return;
  if (!message) {
    banner.hidden = true;
    return;
  }
  banner.replaceChildren(
    el('span', { text: `Kaydedilemedi: ${message}` }),
    el('span', { class: 'ad-pending', text: `${queue.pending()} işlem bekliyor` }),
    el('button', { type: 'button', class: 'btn', text: 'Tekrar dene', onclick: () => { showBanner(null); queue.retry(); } }),
  );
  banner.hidden = false;
}

let toastTimer;
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 1400);
}

function go(nextView, table = current) {
  view = nextView;
  current = table;
  picker = null;
  render();
  root.scrollIntoView({ block: 'start' });
}

// ---------- masalar ----------

function tile(id, open, onClick, disabled = false) {
  const t = open[id];
  const n = id.split('-')[1];
  return el('button', {
    type: 'button',
    class: `ad-tile${t ? ' busy' : ''}`,
    disabled,
    'aria-label': t ? `${tableLabel(id)}, açık, ${fmtKurus(tableTotal(t))}` : `${tableLabel(id)}, boş`,
    onclick: onClick,
  }, [
    el('span', { class: 'ad-tile-no', text: n }),
    t ? el('span', { class: 'ad-tile-sum', text: fmtKurus(tableTotal(t)) }) : null,
  ]);
}

function tableGrid(open, onPick, disabledId) {
  const ids = tableIds(server.settings);
  const groups = [['s', 'Salon'], ['b', 'Bahçe']];
  return groups
    .map(([g, label]) => {
      const list = ids.filter((id) => id.startsWith(`${g}-`));
      if (!list.length) return null;
      return el('section', { class: 'ad-group' }, [
        el('h3', { class: 'ad-group-title', text: label }),
        el('div', { class: 'ad-grid' }, list.map((id) => tile(id, open, () => onPick(id), id === disabledId))),
      ]);
    })
    .filter(Boolean);
}

function setMode(mode) {
  tablesMode = mode;
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* yok say */ }
  render();
}

function renderTables() {
  const open = display();
  const openIds = Object.keys(open);
  const sum = openIds.reduce((s, id) => s + tableTotal(open[id]), 0);
  const toggle = el('div', { class: 'seg', role: 'group', 'aria-label': 'Görünüm' }, [
    el('button', { type: 'button', class: tablesMode === 'list' ? 'active' : '', 'aria-pressed': String(tablesMode === 'list'), text: 'Liste', onclick: () => setMode('list') }),
    el('button', { type: 'button', class: tablesMode === 'plan' ? 'active' : '', 'aria-pressed': String(tablesMode === 'plan'), text: 'Plan', onclick: () => setMode('plan') }),
  ]);
  body.replaceChildren(
    el('div', { class: 'ad-top' }, [
      el('p', { class: 'ad-summary', text: openIds.length ? `${openIds.length} açık masa · ${fmtKurus(sum)}` : 'Açık masa yok' }),
      toggle,
      el('button', { type: 'button', class: 'btn', text: 'Ödenenler', onclick: () => go('paid', null) }),
    ]),
  );
  if (tablesMode === 'plan' && !planData && planError) {
    body.append(
      el('p', { class: 'fp-error', text: 'Plan yüklenemedi — masalar liste olarak gösteriliyor.' }, [
        el('button', { type: 'button', class: 'btn ghost', text: 'Tekrar dene', onclick: () => { planError = false; loadPlan(); render(); } }),
      ]),
      ...tableGrid(open, (id) => go('table', id)),
    );
    return;
  }
  if (tablesMode === 'plan') {
    if (!planData) {
      body.append(el('p', { class: 'hint', text: 'Plan yükleniyor…' }));
      loadPlan();
      return;
    }
    renderPlanView(body, {
      plan: planData.plan,
      settings: server.settings,
      open,
      onPick: (id) => go('table', id),
      onEdit: () => {
        planDraft = reconcile(planData.plan, server.settings.salon).plan; // kaldırılmış masalar düşer
        planDirty = false;
        go('planEdit', null);
      },
    });
    return;
  }
  body.append(...tableGrid(open, (id) => go('table', id)));
}

function renderPlanEdit() {
  planDraft = reconcile(planDraft, server.settings.salon).plan; // düzenlerken sayı değiştiyse
  body.replaceChildren();
  renderPlanEditor(body, {
    draft: planDraft,
    settings: server.settings,
    open: display(),
    onChange: () => { planDirty = true; },
    onCancel: () => {
      if (planDirty && !confirm('Plandaki değişiklikler kaydedilmeyecek. Çıkılsın mı?')) return;
      planDraft = null;
      planDirty = false;
      go('tables', null);
    },
    onSave: async () => {
      try {
        const data = await api('PUT', '/api/floorplan', planDraft);
        planData = { plan: normalizePlan(data.plan), saved: true };
        planDraft = null;
        planDirty = false;
        go('tables', null);
        toast('Plan kaydedildi');
      } catch (err) {
        if (err.message !== 'unauthorized') setStatus(err.message, 'error');
      }
    },
  });
}

// ---------- masa detayı ----------

function lineRow(line) {
  const name = lineName(line);
  const price = (delta) => push({ op: 'price', table: current, key: line.key, delta });
  return el('div', { class: 'ad-line' }, [
    el('div', { class: 'ad-line-name' }, [
      el('span', { class: 'ad-line-qty', text: `${line.qty} ×` }),
      el('span', { text: name }),
    ]),
    el('span', { class: 'ad-line-sum', text: fmtKurus(Math.round(line.price * 100) * line.qty) }),
    el('div', { class: 'ad-line-actions' }, [
      el('button', { type: 'button', class: 'icon-btn', text: '−', 'aria-label': `${name} azalt`, onclick: () => push({ op: 'qty', table: current, key: line.key, delta: -1 }) }),
      el('button', { type: 'button', class: 'icon-btn', text: '+', 'aria-label': `${name} artır`, onclick: () => push({ op: 'qty', table: current, key: line.key, delta: 1 }) }),
      el('button', {
        type: 'button',
        class: 'icon-btn danger',
        text: '✕',
        'aria-label': `${name} sil`,
        onclick: () => {
          if (line.qty > 1 && !confirm(`${line.qty} adet ${name} silinsin mi?`)) return;
          push({ op: 'remove', table: current, key: line.key });
        },
      }),
      el('button', {
        type: 'button',
        class: 'ad-price-btn',
        text: 'Fiyat',
        'aria-label': `${name} fiyatını değiştir`,
        onclick: () => openPriceDialog(line),
      }),
    ]),
  ]);
}

// Fiyat penceresi: ±10 ₺ ve adet seçimi yalnızca pencerede değişir; "Uygula" tek işlem olarak gönderir.
function openPriceDialog(line) {
  const tableId = current;
  const name = lineName(line);
  const base = line.base ?? line.price;
  let steps = 0;
  let count = 1;
  const priceOf = () => line.price + steps * 10;
  const diffText = (p) => {
    const d = p - base;
    return d ? `menü fiyatı ${money.format(base)}, ${d > 0 ? '+' : '−'}${money.format(Math.abs(d))}` : 'menü fiyatı';
  };

  const priceVal = el('strong', { class: 'apd-value' });
  const priceNote = el('p', { class: 'hint apd-note' });
  const countVal = el('strong', { class: 'apd-value' });
  const sumNote = el('p', { class: 'apd-sum' });
  const minus = el('button', { type: 'button', class: 'ad-price-btn', text: '−10 ₺', 'aria-label': 'Fiyatı 10 lira azalt', onclick: () => { steps -= 1; update(); } });
  const plus = el('button', { type: 'button', class: 'ad-price-btn', text: '+10 ₺', 'aria-label': 'Fiyatı 10 lira artır', onclick: () => { steps += 1; update(); } });
  const cMinus = el('button', { type: 'button', class: 'icon-btn', text: '−', 'aria-label': 'Bir adet az', onclick: () => { count -= 1; update(); } });
  const cPlus = el('button', { type: 'button', class: 'icon-btn', text: '+', 'aria-label': 'Bir adet fazla', onclick: () => { count += 1; update(); } });
  const apply = el('button', { type: 'button', class: 'btn primary', text: 'Uygula' });

  function update() {
    const p = priceOf();
    priceVal.textContent = money.format(p);
    priceNote.textContent = diffText(p);
    countVal.textContent = `${count}`;
    minus.disabled = p - 10 < 0;
    plus.disabled = p + 10 > PRICE_MAX;
    cMinus.disabled = count <= 1;
    cPlus.disabled = count >= line.qty;
    apply.disabled = steps === 0;
    const d = steps * 10 * count;
    sumNote.textContent = steps ? `Masa toplamı ${d > 0 ? '+' : '−'}${money.format(Math.abs(d))} değişir` : 'Fiyatı değiştirmek için −10 / +10 kullanın';
  }

  const dlg = el('dialog', { class: 'ad-price-dialog', 'aria-label': `${name} fiyatı` }, [
    el('h3', { text: `${line.name} fiyatı` }),
    line.qty > 1 ? el('div', { class: 'apd-row' }, [
      el('span', { text: `Kaç adede? (masada ${line.qty})` }),
      el('div', { class: 'apd-step' }, [cMinus, countVal, cPlus]),
    ]) : null,
    el('div', { class: 'apd-row' }, [
      el('span', { text: 'Yeni fiyat' }),
      el('div', { class: 'apd-step' }, [minus, priceVal, plus]),
    ]),
    priceNote,
    sumNote,
    el('div', { class: 'apd-actions' }, [
      el('button', { type: 'button', class: 'btn ghost', text: 'Vazgeç', onclick: () => dlg.close() }),
      apply,
    ]),
  ]);
  apply.addEventListener('click', () => {
    const now = display()[tableId]?.lines.find((l) => l.key === line.key);
    if (!now || now.qty < count) {
      toast('Bu satır değişti, lütfen yeniden deneyin');
    } else if (steps) {
      push({ op: 'price', table: tableId, key: line.key, delta: steps * 10, count });
    }
    dlg.close();
  });
  dlg.addEventListener('close', () => dlg.remove());
  update();
  document.body.append(dlg);
  dlg.showModal();
}

function buildPicker() {
  const search = el('input', {
    type: 'search',
    class: 'ad-search',
    placeholder: 'Ürün ara… (ör. çay, künefe)',
    autocomplete: 'off',
    'aria-label': 'Ürün ara',
  });
  const clear = el('button', { type: 'button', class: 'icon-btn ad-clear', text: '✕', 'aria-label': 'Aramayı temizle', hidden: true });
  const list = el('div', { class: 'ad-products' });

  function refresh() {
    const q = search.value;
    clear.hidden = !q;
    if (noMenu) {
      list.replaceChildren(el('p', { class: 'hint', text: 'Adisyon için önce Menü sekmesinden menüyü bir kez "Kaydet ve Yayınla" ile kaydedin.' }));
      return;
    }
    const table = display()[current];
    const qtyOf = (id) => (table ? table.lines.filter((l) => l.itemId === id).reduce((s, l) => s + l.qty, 0) : 0);
    const hits = products.filter((p) => matches(q, p.folded));
    if (!hits.length) {
      list.replaceChildren(el('p', { class: 'hint ad-none', text: 'Ürün bulunamadı' }));
      return;
    }
    const children = [];
    let lastCat = null;
    for (const p of hits) {
      if (!q && p.category !== lastCat) {
        children.push(el('h4', { class: 'ad-cat', text: p.category }));
        lastCat = p.category;
      }
      const n = qtyOf(p.id);
      children.push(el('button', {
        type: 'button',
        class: 'ad-product',
        onclick: () => {
          push({ op: 'add', table: current, itemId: p.id });
          toast(`${p.name} eklendi`);
        },
      }, [
        el('span', { class: 'ad-product-name', text: p.name }),
        n ? el('span', { class: 'ad-product-count', text: `${n}` }) : null,
        el('span', { class: 'ad-product-price', text: money.format(p.price) }),
      ]));
    }
    list.replaceChildren(...children);
  }

  search.addEventListener('input', refresh);
  clear.addEventListener('click', () => { search.value = ''; refresh(); search.focus(); });
  const box = el('div', { class: 'ad-picker' }, [
    el('div', { class: 'ad-search-row' }, [search, clear]),
    list,
  ]);
  refresh();
  return { box, search, refresh };
}

let linesBox;
let totalBox;
let actionsBox;

function renderTableLines() {
  const table = display()[current];
  const lines = table ? table.lines : [];
  linesBox.replaceChildren(...(lines.length
    ? groupLines(lines).map(lineRow)
    : [el('p', { class: 'hint ad-empty', text: 'Bu masa boş. Aşağıdan ürün ekleyin.' })]));
  totalBox.replaceChildren(
    el('span', { text: 'Toplam' }),
    el('strong', { text: fmtKurus(tableTotal(table)) }),
  );
  actionsBox.hidden = !lines.length;
}

function renderTable() {
  const table = display()[current];
  linesBox = el('div', { class: 'ad-lines' });
  totalBox = el('div', { class: 'ad-total' });
  actionsBox = el('div', { class: 'ad-actions' }, [
    el('button', { type: 'button', class: 'btn', text: 'Taşı / birleştir', onclick: () => go('move') }),
    el('button', { type: 'button', class: 'btn primary ad-close', text: 'Masayı kapat', onclick: () => go('close') }),
  ]);
  picker = buildPicker();
  body.replaceChildren(
    el('div', { class: 'ad-head' }, [
      el('button', { type: 'button', class: 'btn ghost', text: '← Masalar', onclick: () => go('tables', null) }),
      el('h2', { class: 'ad-title', text: tableLabel(current) }),
      el('span', { class: 'ad-opened', text: table ? `Açılış ${fmtTime.format(new Date(table.openedAt))}` : '' }),
    ]),
    el('div', { class: 'ad-table' }, [
      el('div', { class: 'ad-bill panel' }, [linesBox, totalBox, actionsBox]),
      el('div', { class: 'ad-pick panel' }, [picker.box]),
    ]),
  );
  renderTableLines();
  if (window.matchMedia('(min-width: 900px)').matches) picker.search.focus();
}

// ---------- kapat / taşı (bir sonraki adımda genişletilir) ----------

function renderClose() {
  const table = display()[current];
  if (!table) return go('tables', null);
  body.replaceChildren(
    el('div', { class: 'ad-closebox panel' }, [
      el('h2', { class: 'ad-title', text: `${tableLabel(current)} — Hesap` }),
      el('div', { class: 'ad-close-lines' }, groupLines(table.lines).map((l) => el('div', { class: 'ad-close-line' }, [
        el('span', { text: `${l.qty} × ${lineName(l)}` }),
        el('span', { text: fmtKurus(Math.round(l.price * 100) * l.qty) }),
      ]))),
      el('p', { class: 'ad-bigtotal', text: fmtKurus(tableTotal(table)) }),
      el('div', { class: 'ad-close-actions' }, [
        el('button', { type: 'button', class: 'btn ghost', text: 'Vazgeç', onclick: () => go('table') }),
        el('button', {
          type: 'button',
          class: 'btn primary ad-paid',
          text: 'Ödendi',
          onclick: () => {
            const label = tableLabel(current);
            const total = tableTotal(table);
            push({ op: 'pay', table: current });
            go('tables', null);
            toast(`${label} kapatıldı · ${fmtKurus(total)}`);
          },
        }),
      ]),
    ]),
  );
}

function renderMove() {
  const open = display();
  const from = current;
  body.replaceChildren(
    el('div', { class: 'ad-head' }, [
      el('button', { type: 'button', class: 'btn ghost', text: '← Vazgeç', onclick: () => go('table', from) }),
      el('h2', { class: 'ad-title', text: `${tableLabel(from)} → hangi masaya?` }),
    ]),
    el('p', { class: 'hint', text: 'Dolu bir masa seçerseniz siparişler o masadakilerle birleştirilir.' }),
    ...tableGrid(open, (to) => {
      if (open[to] && !confirm(`${tableLabel(to)} dolu. Siparişler birleştirilsin mi?`)) return;
      push({ op: 'move', from, to });
      go('table', to);
      toast(`${tableLabel(from)} → ${tableLabel(to)} taşındı`);
    }, from),
  );
}

function renderPaid() {
  renderPaidView(body, {
    today: businessDayOf(Date.now()), // panel gece boyu açık kalsa da "bugün" doğru olsun
    onBack: () => go('tables', null),
    onReopen: (record) => {
      push({ op: 'reopen', day: record.day, id: record.id });
      go('tables', null);
      toast(`${record.label} yeniden açıldı`);
    },
    waitQueue: () => new Promise((resolve) => {
      const check = () => (queue.pending() ? setTimeout(check, 100) : resolve());
      check();
    }),
  });
}

// ---------- çizim ----------

function render() {
  if (!body) return;
  updateTabIndicator();
  if (!loaded) {
    body.replaceChildren(loadError
      ? el('div', { class: 'ad-loaderr' }, [
        el('p', { text: `Masalar yüklenemedi: ${loadError}` }),
        el('p', { class: 'hint', text: 'Birkaç saniye içinde kendiliğinden tekrar denenecek.' }),
        el('button', { type: 'button', class: 'btn primary', text: 'Tekrar dene', onclick: () => { loadError = null; render(); loadState(); } }),
      ])
      : el('p', { class: 'hint', text: 'Yükleniyor…' }));
    return;
  }
  if (view === 'table') renderTable();
  else if (view === 'close') renderClose();
  else if (view === 'move') renderMove();
  else if (view === 'paid') renderPaid();
  else if (view === 'planEdit') renderPlanEdit();
  else renderTables();
}

// Arama kutusunu ve kaydırmayı bozmadan yalnızca değişen kısımları günceller.
function renderLight() {
  updateTabIndicator();
  if (view === 'table' && picker) {
    renderTableLines();
    picker.refresh();
  } else if (view === 'tables') renderTables();
}

export const adisyonTab = {
  id: 'adisyon',
  label: 'Adisyon',
  mount(container) {
    root = container;
    banner = el('div', { class: 'ad-banner', role: 'alert', hidden: true });
    noticeEl = el('div', { class: 'ad-notice', role: 'alert', hidden: true });
    syncEl = el('span', { class: 'ad-sync ok', 'aria-live': 'polite', text: '' });
    body = el('div', { class: 'ad-body' });
    toastEl = el('div', { class: 'ad-toast', role: 'status', hidden: true });
    root.append(syncEl, banner, noticeEl, body, toastEl);
    updateSync();
    render();
    menuState.onChange(loadProducts); // menü kaydedilince fiyatlar güncellensin
    window.addEventListener('barlas:login', () => queue.resume());
    window.addEventListener('barlas:tables', () => { loadState(); loadPlan(); });
    window.addEventListener('barlas:tabs-changed', loadState); // masadan gelen sipariş onaylandı
    window.addEventListener('barlas:tab', () => setTimeout(updateTabIndicator, 0));
    // Başka sekmedeyken de açık masa bilgisi güncel kalsın (dakikada bir).
    setInterval(() => {
      if (!session.token || document.getElementById('editorView').hidden) return;
      if (activeTab()?.id === 'adisyon' || queue.pending() || document.visibilityState !== 'visible') return;
      loadState();
    }, 60_000);
  },
  onShow() {
    loadProducts();
    queue.start(); // önceki oturumdan kalan gönderilmemiş işlemler varsa gönder
    loadState();
    if (view !== 'planEdit') loadPlan();
  },
  isDirty: () => queue.pending() > 0 || (view === 'planEdit' && planDirty),
};
