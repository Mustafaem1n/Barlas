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
