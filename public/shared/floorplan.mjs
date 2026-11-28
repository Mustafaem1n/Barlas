// Kuş bakışı salon planı kuralları — sunucu (/api/floorplan) ve panel ortak kullanır.
// Koordinatlar oransal (0–1) ve öğenin merkez noktasıdır; plan alanı 4:3 oranındadır.

export const ITEM_KINDS = { door: 'Kapı', cashier: 'Kasa', wc: 'Tuvalet', bar: 'Bar', stage: 'Sahne', custom: '' };

export const ITEM_DEFAULTS = {
  door: { w: 0.10, h: 0.05 },
  cashier: { w: 0.14, h: 0.09 },
  wc: { w: 0.12, h: 0.10 },
  bar: { w: 0.30, h: 0.10 },
  stage: { w: 0.34, h: 0.18 },
  custom: { w: 0.14, h: 0.08 },
};

const MAX_ITEMS = 40;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round = (v) => Math.round(v * 10000) / 10000;
const pos = (v) => round(clamp(v, 0.03, 0.97));
const size = (v) => round(clamp(v, 0.04, 0.8));
// Açı derece cinsinden, tam sayı, 0–359.
const angle = (v) => (typeof v === 'number' && Number.isFinite(v) ? ((Math.round(v) % 360) + 360) % 360 : 0);
const newId = () => `o-${Math.random().toString(16).slice(2, 10)}`;

export function normalizePlan(input) {
  const src = input && typeof input === 'object' ? input : {};
  const tables = {};
  for (const [id, t] of Object.entries(src.tables && typeof src.tables === 'object' ? src.tables : {})) {
    if (!/^s-\d{1,3}$/.test(id) || !t) continue;
    const x = num(t.x);
    const y = num(t.y);
    if (x === null || y === null) continue;
    tables[id] = { x: pos(x), y: pos(y), shape: t.shape === 'round' ? 'round' : 'square', rot: angle(t.rot) };
  }

  const items = [];
  const seen = new Set();
  for (const it of Array.isArray(src.items) ? src.items : []) {
    if (items.length >= MAX_ITEMS) break;
    if (!it || !Object.hasOwn(ITEM_KINDS, it.kind)) continue;
    const x = num(it.x);
    const y = num(it.y);
    if (x === null || y === null) continue;
    let label = typeof it.label === 'string' ? it.label.trim().slice(0, 20) : '';
    if (it.kind === 'custom' && !label) continue;
    if (!label) label = ITEM_KINDS[it.kind];
    const def = ITEM_DEFAULTS[it.kind];
    let id = typeof it.id === 'string' && /^[\w-]{1,40}$/.test(it.id) ? it.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    items.push({
      id,
      kind: it.kind,
      label,
      x: pos(x),
      y: pos(y),
      w: size(num(it.w) ?? def.w),
      h: size(num(it.h) ?? def.h),
      rot: angle(it.rot),
    });
  }
  return { tables, items };
}

// Telefonda (yaklaşık 343×257 px plan alanı) masalar en az 44 px olur: merkezler bundan
// yakınsa masalar üst üste biner ve yanlış masaya dokunulabilir.
export const PHONE_MIN = { w: 0.13, h: 0.172 };

// Telefonda üst üste binecek masaların kimlikleri.
export function overlaps(plan) {
  const ids = Object.keys(plan.tables || {});
  const bad = new Set();
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = plan.tables[ids[i]];
      const b = plan.tables[ids[j]];
      if (Math.abs(a.x - b.x) < PHONE_MIN.w && Math.abs(a.y - b.y) < PHONE_MIN.h) {
        bad.add(ids[i]);
        bad.add(ids[j]);
      }
    }
  }
  return bad;
}

// Plan hiç kaydedilmemişse masalar ızgaraya dizilir: en fazla 5 satır, 5–7 sütun
// (35 masaya kadar telefonda bile üst üste binmez).
export function autoLayout(count) {
  const cols = Math.max(5, Math.ceil(count / 5));
  const rows = Math.max(1, Math.ceil(count / cols));
  const tables = {};
  for (let i = 0; i < count; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    tables[`s-${i + 1}`] = { x: round((c + 0.5) / cols), y: round((r + 0.5) / rows), shape: 'square', rot: 0 };
  }
  return tables;
}

// Planı güncel salon masa sayısına uydurur: fazla masalar düşer, eksikler "yerleşmemiş" olur.
export function reconcile(plan, salonCount) {
  const tables = {};
  const placed = [];
  const unplaced = [];
  for (let i = 1; i <= salonCount; i++) {
    const id = `s-${i}`;
    if (plan.tables[id]) {
      tables[id] = { ...plan.tables[id] };
      placed.push(id);
    } else {
      unplaced.push(id);
    }
  }
  return { placed, unplaced, plan: { tables, items: plan.items.map((it) => ({ ...it })) } };
}

export function isEmptyPlan(plan) {
  return !Object.keys(plan.tables || {}).length && !(plan.items || []).length;
}
