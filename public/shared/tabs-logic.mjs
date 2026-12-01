// Adisyon kuralları — hem sunucu (netlify/functions/tabs.mjs) hem panel kullanır.
// Fonksiyonlar girdiyi değiştirmez, yeni nesne döner. Tutarlar kuruş tamsayıdır.

export const kurus = (price) => Math.round(Number(price) * 100);

export function normalizeSettings(input) {
  const s = input && typeof input === 'object' ? input : {};
  const clamp = (v, d) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(200, Math.max(0, n)) : d;
  };
  return { salon: clamp(s.salon ?? 20, 20), garden: clamp(s.garden ?? 0, 0) };
}

export function tableIds({ salon, garden }) {
  return [
    ...Array.from({ length: salon }, (_, i) => `s-${i + 1}`),
    ...Array.from({ length: garden }, (_, i) => `b-${i + 1}`),
  ];
}

export function tableLabel(id) {
  const [g, n] = String(id).split('-');
  return g === 'b' ? `Bahçe ${n}` : `Masa ${n}`;
}

export const lineKey = (itemId, priceKurus) => `${itemId}@${priceKurus}`;

const clone = (open) => JSON.parse(JSON.stringify(open || {}));

export function mergeLines(a, b) {
  const out = (a || []).map((l) => ({ ...l }));
  for (const line of b || []) {
    const same = out.find((l) => l.key === line.key);
    if (same) same.qty += line.qty;
    else out.push({ ...line });
  }
  return out;
}

export function addItem(open, tableId, item, qty = 1, now = new Date().toISOString()) {
  const o = clone(open);
  const table = o[tableId] || (o[tableId] = { openedAt: now, lines: [] });
  const line = { key: lineKey(item.id, kurus(item.price)), itemId: item.id, name: item.name, price: Number(item.price), qty };
  table.lines = mergeLines(table.lines, [line]);
  return o;
}

export function changeQty(open, tableId, key, delta) {
  const o = clone(open);
  const table = o[tableId];
  if (!table) return o;
  table.lines = table.lines
    .map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l))
    .filter((l) => l.qty > 0);
  if (!table.lines.length) delete o[tableId];
  return o;
}

export function removeLine(open, tableId, key) {
  const o = clone(open);
  const table = o[tableId];
  if (!table) return o;
  table.lines = table.lines.filter((l) => l.key !== key);
  if (!table.lines.length) delete o[tableId];
  return o;
}

export const PRICE_MAX = 100000;

// `count` adedin fiyatını delta TL değiştirir: adetler satırdan ayrılır, yeni fiyatlı satıra eklenir.
// Menü fiyatı `base` alanında taşınır (yalnızca fiyat farklıyken); menü fiyatına dönünce normal satırla birleşir.
export function repriceOne(open, tableId, key, delta, count = 1) {
  const o = clone(open);
  const table = o[tableId];
  const line = table && table.lines.find((l) => l.key === key);
  if (!line) throw new Error('Bu satır artık yok');
  if (!Number.isInteger(count) || count < 1 || count > line.qty) throw new Error('Geçersiz adet');
  const base = line.base ?? line.price;
  const price = (kurus(line.price) + kurus(delta)) / 100;
  if (price < 0) throw new Error('Fiyat 0 ₺\'nin altına inemez');
  if (price > PRICE_MAX) throw new Error('Fiyat çok yüksek');
  const idx = table.lines.findIndex((l) => l.key === key);
  table.lines = table.lines
    .map((l) => (l.key === key ? { ...l, qty: l.qty - count } : l))
    .filter((l) => l.qty > 0);
  const moved = { key: lineKey(line.itemId, kurus(price)), itemId: line.itemId, name: line.name, price, qty: count };
  if (kurus(price) !== kurus(base)) moved.base = base;
  const at = table.lines.findIndex((l) => l.key === moved.key);
  if (at >= 0) table.lines[at] = { ...table.lines[at], qty: table.lines[at].qty + count };
  else table.lines.splice(count < line.qty ? idx + 1 : idx, 0, moved);
  return o;
}

// Ekranda aynı ürünün satırları alt alta: ürün ilk göründüğü yerde, içinde menü fiyatlı satır önce, sonra fiyata göre.
export function groupLines(lines) {
  const order = [];
  const groups = new Map();
  for (const l of lines || []) {
    if (!groups.has(l.itemId)) { groups.set(l.itemId, []); order.push(l.itemId); }
    groups.get(l.itemId).push(l);
  }
  const rank = (l) => (l.base == null ? -1 : kurus(l.price));
  return order.flatMap((id) => groups.get(id).slice().sort((x, y) => rank(x) - rank(y)));
}

// Ekranda gösterilecek satır adı: menü fiyatından farklıysa farkı ekler ("Waffle (+30)").
export function lineName(line) {
  if (line.base == null) return line.name;
  const diff = (kurus(line.price) - kurus(line.base)) / 100;
  if (!diff) return line.name;
  const n = Number.isInteger(diff) ? Math.abs(diff) : Math.abs(diff).toFixed(2);
  return `${line.name} (${diff > 0 ? '+' : '−'}${n})`;
}

const earlier = (a, b) => (!a ? b : !b ? a : a < b ? a : b);

export function restoreLines(open, tableId, lines, openedAt) {
  const o = clone(open);
  const table = o[tableId];
  o[tableId] = table
    ? { openedAt: earlier(table.openedAt, openedAt), lines: mergeLines(table.lines, lines) }
    : { openedAt, lines: mergeLines([], lines) };
  return o;
}

export function moveTable(open, from, to) {
  if (from === to) throw new Error('Kaynak ve hedef aynı masa');
  const src = open && open[from];
  if (!src || !src.lines.length) throw new Error('Taşınacak masada sipariş yok');
  const o = restoreLines(open, to, src.lines, src.openedAt);
  delete o[from];
  return o;
}

export function tableTotal(table) {
  return (table?.lines || []).reduce((sum, l) => sum + kurus(l.price) * l.qty, 0);
}

// İş günü (sunucudaki businessDay ile aynı): İstanbul saatiyle 05:00'te döner. Türkiye sabit UTC+3.
export function businessDayOf(ms = Date.now()) {
  return new Date(ms + (3 - 5) * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Panel sekmesinde gösterilecek açık masa özeti: salon önce (sayıca sıralı), sonra bahçe "B<n>".
export function openTablesSummary(open, max = 4) {
  const ids = Object.keys(open || {}).filter((id) => open[id]?.lines?.length);
  ids.sort((a, b) => {
    const [ga, na] = a.split('-');
    const [gb, nb] = b.split('-');
    return ga === gb ? Number(na) - Number(nb) : ga === 's' ? -1 : 1;
  });
  const short = ids.map((id) => (id.startsWith('b-') ? `B${id.slice(2)}` : id.slice(2)));
  const head = short.slice(0, max).join(' · ');
  const items = ids.map((id) => ({ id, label: tableLabel(id), total: tableTotal(open[id]) }));
  return {
    count: ids.length,
    short: ids.length > max ? `${head} +${ids.length - max}` : head,
    full: ids.length ? `Açık: ${ids.map(tableLabel).join(', ')}` : '',
    items,
    total: items.reduce((s, it) => s + it.total, 0),
  };
}
