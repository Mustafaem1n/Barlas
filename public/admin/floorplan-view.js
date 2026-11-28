// Kuş bakışı salon planı: görüntüleme (masaya dokun → sipariş) ve düzenleme (sürükle-bırak).
import { el } from './core.js';
import { ITEM_KINDS, ITEM_DEFAULTS, reconcile, overlaps } from '../shared/floorplan.mjs';
import { tableTotal, tableLabel } from '../shared/tabs-logic.mjs';

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmtKurus = (k) => money.format(Math.round(k / 100));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pct = (v) => `${(v * 100).toFixed(2)}%`;

function place(node, x, y) {
  node.style.left = pct(x);
  node.style.top = pct(y);
}

function turn(node, rot) {
  node.style.setProperty('--rot', `${rot || 0}deg`);
}

function itemNode(it, selected) {
  const label = el('span', { text: it.label });
  // Yazı ters dönmesin: 90°–270° arasında etiket 180° çevrilir.
  label.style.setProperty('--lrot', it.rot > 90 && it.rot <= 270 ? '180deg' : '0deg');
  const n = el('div', { class: `fp-item fp-k-${it.kind}${selected ? ' selected' : ''}` }, [label]);
  place(n, it.x, it.y);
  turn(n, it.rot);
  n.style.width = pct(it.w);
  n.style.height = pct(it.h);
  return n;
}

function tableNode(id, t, open, { tag = 'button', selected = false } = {}) {
  const bill = open[id];
  const n = el(tag, {
    class: `fp-table${t.shape === 'round' ? ' round' : ''}${bill ? ' busy' : ''}${selected ? ' selected' : ''}`,
    'aria-label': bill ? `${tableLabel(id)}, açık, ${fmtKurus(tableTotal(bill))}` : `${tableLabel(id)}, boş`,
  }, [
    // İçerik ters yöne çevrilir: masa dönse de numara düz okunur.
    el('span', { class: 'fp-in' }, [
      el('span', { class: 'fp-no', text: id.split('-')[1] }),
      bill ? el('span', { class: 'fp-sum', text: fmtKurus(tableTotal(bill)) }) : null,
    ]),
  ]);
  if (tag === 'button') n.type = 'button';
  place(n, t.x, t.y);
  turn(n, t.rot);
  return n;
}

function strip(title, ids, open, onTap, selectedId) {
  if (!ids.length) return null;
  return el('section', { class: 'fp-strip' }, [
    el('h4', { text: title }),
    el('div', { class: 'fp-strip-row' }, ids.map((id) => {
      const bill = open[id];
      return el('button', {
        type: 'button',
        class: `ad-tile fp-mini${bill ? ' busy' : ''}${selectedId === id ? ' selected' : ''}`,
        'aria-label': tableLabel(id),
        onclick: () => onTap(id),
      }, [
        el('span', { class: 'ad-tile-no', text: id.split('-')[1] }),
        bill ? el('span', { class: 'ad-tile-sum', text: fmtKurus(tableTotal(bill)) }) : null,
      ]);
    })),
  ]);
}

// ---------- görüntüleme ----------

export function renderPlanView(container, { plan, settings, open, onPick, onEdit }) {
  const { plan: p, unplaced } = reconcile(plan, settings.salon);
  const stage = el('div', { class: 'fp-stage' }, [
    ...p.items.map((it) => itemNode(it, false)),
    ...Object.entries(p.tables).map(([id, t]) => {
      const n = tableNode(id, t, open);
      n.addEventListener('click', () => onPick(id));
      return n;
    }),
  ]);
  const gardenIds = Array.from({ length: settings.garden }, (_, i) => `b-${i + 1}`);
  const crowded = overlaps(p).size > 0;
  container.append(...[
    crowded ? el('p', { class: 'fp-warn', text: 'Bazı masalar telefonda üst üste biniyor; yanlış masaya dokunmamak için "Planı düzenle"den biraz aralayın.' }) : null,
    stage,
    strip('Yerleşmemiş salon masaları', unplaced, open, onPick),
    strip('Bahçe', gardenIds, open, onPick),
    el('div', { class: 'fp-edit-row' }, [
      el('button', { type: 'button', class: 'btn ghost', text: 'Planı düzenle', onclick: onEdit }),
    ]),
  ].filter(Boolean)); // boş şeritler (null) metin olarak eklenmesin
}

// ---------- düzenleme ----------

// draft yerinde değiştirilir; her değişiklikte onChange çağrılır.
export function renderPlanEditor(container, { draft, settings, open, onChange, onSave, onCancel }) {
  let selected = null; // { type: 'table'|'item', id }
  let placing = null; // yerleşmemiş masa: plana dokununca oraya konur

  const stage = el('div', { class: 'fp-stage editing' });
  const warn = el('p', { class: 'fp-warn', hidden: true, text: 'Kırmızı çerçeveli masalar telefonda üst üste biner; yanlış masaya dokunulmaması için biraz aralayın.' });
  const tableNodes = new Map();
  const tools = el('div', { class: 'fp-tools' });
  const ctx = el('div', { class: 'fp-ctx' });
  const trayBox = el('div');

  function select(sel) {
    selected = sel;
    draw();
  }

  function drag(node, get, set) {
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      node.setPointerCapture(e.pointerId);
      const rect = stage.getBoundingClientRect();
      const start = { x: e.clientX, y: e.clientY };
      const orig = get();
      let moved = false;
      const move = (ev) => {
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        const x = clamp(orig.x + dx / rect.width, 0.03, 0.97);
        const y = clamp(orig.y + dy / rect.height, 0.03, 0.97);
        set(Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000);
        place(node, x, y);
      };
      const end = () => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', end);
        node.removeEventListener('pointercancel', end);
        if (moved) {
          onChange();
          markOverlaps();
        }
        node.dispatchEvent(new CustomEvent('fp-tap', { detail: { moved } }));
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', end);
      node.addEventListener('pointercancel', end);
    });
  }

  function drawStage() {
    const nodes = [];
    for (const it of draft.items) {
      const n = itemNode(it, selected?.type === 'item' && selected.id === it.id);
      drag(n, () => ({ x: it.x, y: it.y }), (x, y) => { it.x = x; it.y = y; });
      n.addEventListener('fp-tap', () => select({ type: 'item', id: it.id }));
      nodes.push(n);
    }
    tableNodes.clear();
    for (const [id, t] of Object.entries(draft.tables)) {
      const n = tableNode(id, t, open, { tag: 'div', selected: selected?.type === 'table' && selected.id === id });
      tableNodes.set(id, n);
      drag(n, () => ({ x: t.x, y: t.y }), (x, y) => { t.x = x; t.y = y; });
      n.addEventListener('fp-tap', () => select({ type: 'table', id }));
      nodes.push(n);
    }
    stage.replaceChildren(...nodes);
    stage.classList.toggle('placing', Boolean(placing));
    markOverlaps();
  }

  // Telefonda üst üste binecek masaları kırmızı çerçeveyle göster.
  function markOverlaps() {
    const bad = overlaps(draft);
    for (const [id, n] of tableNodes) n.classList.toggle('overlap', bad.has(id));
    warn.hidden = !bad.size;
  }

  // Yerleşmemiş masa seçiliyse plana dokunulan yere konur.
  stage.addEventListener('click', (e) => {
    if (!placing || e.target !== stage) return;
    const rect = stage.getBoundingClientRect();
    draft.tables[placing] = {
      x: Math.round(clamp((e.clientX - rect.left) / rect.width, 0.03, 0.97) * 10000) / 10000,
      y: Math.round(clamp((e.clientY - rect.top) / rect.height, 0.03, 0.97) * 10000) / 10000,
      shape: 'square',
      rot: 0,
    };
    selected = { type: 'table', id: placing };
    placing = null;
    onChange();
    draw();
  });

  function drawTools() {
    const add = (kind) => () => {
      let label = ITEM_KINDS[kind];
      if (kind === 'custom') {
        label = (prompt('Bu yerin adı ne olsun? (ör. Mutfak)') || '').trim().slice(0, 20);
        if (!label) return;
      }
      const id = `o-${Math.random().toString(16).slice(2, 10)}`;
      draft.items.push({ id, kind, label, x: 0.5, y: 0.5, rot: 0, ...ITEM_DEFAULTS[kind] });
      selected = { type: 'item', id };
      onChange();
      draw();
    };
    tools.replaceChildren(
      ...['door', 'cashier', 'wc', 'bar', 'stage'].map((k) => el('button', { type: 'button', class: 'btn', text: `+ ${ITEM_KINDS[k]}`, onclick: add(k) })),
      el('button', { type: 'button', class: 'btn', text: '+ Diğer', onclick: add('custom') }),
    );
  }

  function drawCtx() {
    if (!selected) {
      ctx.replaceChildren(el('p', { class: 'hint', text: placing
        ? `${tableLabel(placing)}: plan üzerinde koymak istediğiniz yere dokunun.`
        : 'Masaları ve yerleri sürükleyerek taşıyın. Ayarlamak için birine dokunun.' }));
      return;
    }
    // Döndürme: her basışta 15°.
    const rotate = (obj) => [
      el('button', { type: 'button', class: 'btn', text: '⟲', title: 'Sola döndür (15°)', 'aria-label': 'Sola döndür', onclick: () => { obj.rot = ((obj.rot || 0) + 345) % 360; onChange(); draw(); } }),
      el('span', { class: 'fp-angle', text: `${obj.rot || 0}°` }),
      el('button', { type: 'button', class: 'btn', text: '⟳', title: 'Sağa döndür (15°)', 'aria-label': 'Sağa döndür', onclick: () => { obj.rot = ((obj.rot || 0) + 15) % 360; onChange(); draw(); } }),
    ];
    if (selected.type === 'table') {
      const t = draft.tables[selected.id];
      const shape = (s) => () => { t.shape = s; onChange(); draw(); };
      ctx.replaceChildren(
        el('strong', { text: tableLabel(selected.id) }),
        el('button', { type: 'button', class: `btn${t.shape !== 'round' ? ' primary' : ''}`, text: 'Kare', onclick: shape('square') }),
        el('button', { type: 'button', class: `btn${t.shape === 'round' ? ' primary' : ''}`, text: 'Yuvarlak', onclick: shape('round') }),
        ...rotate(t),
        el('button', { type: 'button', class: 'btn ghost', text: 'Tamam', onclick: () => select(null) }),
      );
      return;
    }
    const it = draft.items.find((x) => x.id === selected.id);
    if (!it) { selected = null; drawCtx(); return; }
    const resize = (f) => () => {
      it.w = Math.round(clamp(it.w * f, 0.04, 0.8) * 10000) / 10000;
      it.h = Math.round(clamp(it.h * f, 0.04, 0.8) * 10000) / 10000;
      onChange();
      draw();
    };
    ctx.replaceChildren(
      el('strong', { text: it.label }),
      el('button', { type: 'button', class: 'btn', text: 'Büyüt', onclick: resize(1.2) }),
      el('button', { type: 'button', class: 'btn', text: 'Küçült', onclick: resize(1 / 1.2) }),
      ...rotate(it),
      el('button', {
        type: 'button',
        class: 'btn ghost danger',
        text: 'Sil',
        onclick: () => {
          draft.items = draft.items.filter((x) => x.id !== it.id);
          selected = null;
          onChange();
          draw();
        },
      }),
      el('button', { type: 'button', class: 'btn ghost', text: 'Tamam', onclick: () => select(null) }),
    );
  }

  function drawTray() {
    const unplaced = [];
    for (let i = 1; i <= settings.salon; i++) if (!draft.tables[`s-${i}`]) unplaced.push(`s-${i}`);
    trayBox.replaceChildren(...[strip('Yerleşmemiş masalar — seçip plana dokunun', unplaced, open, (id) => {
      placing = placing === id ? null : id;
      selected = null;
      draw();
    }, placing)].filter(Boolean));
  }

  function draw() {
    drawStage();
    drawCtx();
    drawTray();
  }

  drawTools();
  draw();
  container.append(
    el('div', { class: 'fp-edit-head' }, [
      el('h3', { class: 'ad-group-title', text: 'Planı düzenle' }),
      el('div', { class: 'fp-edit-actions' }, [
        el('button', { type: 'button', class: 'btn ghost', text: 'İptal', onclick: onCancel }),
        el('button', { type: 'button', class: 'btn primary', text: 'Kaydet', onclick: onSave }),
      ]),
    ]),
    tools,
    ctx,
    warn,
    stage,
    trayBox,
  );
}
