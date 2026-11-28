// Adisyon sekmesi: masalar, masa detayı, arama kutulu ürün seçici.
// İşlemler sıraya konup tek tek sunucuya gider; ekranda hemen (iyimser) görünür.
import { api, el, setStatus } from './core.js';
import { menuState } from './menu-state.js';
import { fold, matches } from '../shared/search.mjs';
import { createQueue } from '../shared/queue.mjs';
import {
  addItem, changeQty, removeLine, moveTable, tableTotal, tableIds, tableLabel,
} from '../shared/tabs-logic.mjs';
import { renderPaidView } from './paid-view.js';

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

// ---------- sunucu + kuyruk ----------

const queue = createQueue({
  send: (op) => api('POST', '/api/tabs', op),
  onState: (state, remaining) => {
    server.open = state.open;
    updateSync();
    if (!remaining) render();
    else renderLight();
  },
  onError: (message) => { showBanner(message); updateSync(); },
  onPause: () => showBanner(null),
});

// Kuyrukta bekleyen işlemler sunucu durumuna yerelde uygulanır (ekranda anında görünsün).
function display() {
  let open = server.open;
  for (const op of queue.ops()) {
    try {
      if (op.op === 'add') {
        const item = productIndex.get(op.itemId);
        if (item) open = addItem(open, op.table, item, 1, new Date().toISOString());
      } else if (op.op === 'qty') open = changeQty(open, op.table, op.key, op.delta);
      else if (op.op === 'remove') open = removeLine(open, op.table, op.key);
      else if (op.op === 'move') open = moveTable(open, op.from, op.to);
      else if (op.op === 'pay') { open = { ...open }; delete open[op.table]; }
    } catch { /* sunucu karar verir */ }
  }
  return open;
}

function push(op) {
  queue.push(op);
  updateSync();
  renderLight();
}

// Kasadaki kişi her işlemin kaydedildiğini görsün.
function updateSync() {
  if (!syncEl) return;
  const n = queue.pending();
  root.dataset.pending = String(n);
  syncEl.className = `ad-sync${n ? ' busy' : ' ok'}`;
  syncEl.textContent = n ? `Kaydediliyor… (${n})` : 'Kaydedildi ✓';
}

async function loadState() {
  if (queue.pending()) return; // bekleyen işlem varken sunucu durumu üzerine yazılmasın
  try {
    server = await api('GET', '/api/tabs');
    loaded = true;
    render();
  } catch (err) {
    if (err.message !== 'unauthorized') setStatus(err.message, 'error');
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

function renderTables() {
  const open = display();
  const openIds = Object.keys(open);
  const sum = openIds.reduce((s, id) => s + tableTotal(open[id]), 0);
  body.replaceChildren(
    el('div', { class: 'ad-top' }, [
      el('p', { class: 'ad-summary', text: openIds.length ? `${openIds.length} açık masa · ${fmtKurus(sum)}` : 'Açık masa yok' }),
      el('button', { type: 'button', class: 'btn', text: 'Ödenenler', onclick: () => go('paid', null) }),
    ]),
    ...tableGrid(open, (id) => go('table', id)),
  );
}

// ---------- masa detayı ----------

function lineRow(line) {
  return el('div', { class: 'ad-line' }, [
    el('div', { class: 'ad-line-name' }, [
      el('span', { class: 'ad-line-qty', text: `${line.qty} ×` }),
      el('span', { text: line.name }),
    ]),
    el('span', { class: 'ad-line-sum', text: fmtKurus(Math.round(line.price * 100) * line.qty) }),
    el('div', { class: 'ad-line-actions' }, [
      el('button', { type: 'button', class: 'icon-btn', text: '−', 'aria-label': `${line.name} azalt`, onclick: () => push({ op: 'qty', table: current, key: line.key, delta: -1 }) }),
      el('button', { type: 'button', class: 'icon-btn', text: '+', 'aria-label': `${line.name} artır`, onclick: () => push({ op: 'qty', table: current, key: line.key, delta: 1 }) }),
      el('button', {
        type: 'button',
        class: 'icon-btn danger',
        text: '✕',
        'aria-label': `${line.name} sil`,
        onclick: () => {
          if (line.qty > 1 && !confirm(`${line.qty} adet ${line.name} silinsin mi?`)) return;
          push({ op: 'remove', table: current, key: line.key });
        },
      }),
    ]),
  ]);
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
    ? lines.map(lineRow)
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
      el('div', { class: 'ad-close-lines' }, table.lines.map((l) => el('div', { class: 'ad-close-line' }, [
        el('span', { text: `${l.qty} × ${l.name}` }),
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
    day: server.businessDay,
    today: server.businessDay,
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
  if (!loaded) {
    body.replaceChildren(el('p', { class: 'hint', text: 'Yükleniyor…' }));
    return;
  }
  if (view === 'table') renderTable();
  else if (view === 'close') renderClose();
  else if (view === 'move') renderMove();
  else if (view === 'paid') renderPaid();
  else renderTables();
}

// Arama kutusunu ve kaydırmayı bozmadan yalnızca değişen kısımları günceller.
function renderLight() {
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
    syncEl = el('span', { class: 'ad-sync ok', 'aria-live': 'polite', text: '' });
    body = el('div', { class: 'ad-body' });
    toastEl = el('div', { class: 'ad-toast', role: 'status', hidden: true });
    root.append(syncEl, banner, body, toastEl);
    updateSync();
    render();
    menuState.onChange(loadProducts); // menü kaydedilince fiyatlar güncellensin
    window.addEventListener('barlas:login', () => queue.resume());
    window.addEventListener('barlas:tables', () => { loaded = false; loadState(); });
  },
  onShow() {
    loadProducts();
    loadState();
  },
  isDirty: () => queue.pending() > 0,
};
