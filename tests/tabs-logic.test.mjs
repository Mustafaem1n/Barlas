import test from 'node:test';
import assert from 'node:assert/strict';
import {
  kurus, tableIds, tableLabel, lineKey, addItem, changeQty, removeLine, mergeLines,
  moveTable, tableTotal, restoreLines, normalizeSettings, repriceOne, lineName, groupLines,
} from '../public/shared/tabs-logic.mjs';

const cay = { id: 'cay', name: 'Çay', price: 30 };
const kahve = { id: 'kahve', name: 'Türk Kahvesi', price: 90 };
const T0 = '2026-12-04T18:00:00.000Z';
const T1 = '2026-12-04T19:00:00.000Z';

test('tableIds ve tableLabel', () => {
  assert.deepEqual(tableIds({ salon: 2, garden: 1 }), ['s-1', 's-2', 'b-1']);
  assert.equal(tableLabel('s-4'), 'Masa 4');
  assert.equal(tableLabel('b-2'), 'Bahçe 2');
});

test('addItem: yeni masa açar, aynı ürün aynı fiyat → adet artar, girdi değişmez', () => {
  const empty = {};
  const a = addItem(empty, 's-4', cay, 1, T0);
  assert.deepEqual(empty, {});
  assert.equal(a['s-4'].openedAt, T0);
  const b = addItem(a, 's-4', cay, 1, T1);
  assert.equal(a['s-4'].lines[0].qty, 1);
  assert.deepEqual(b['s-4'].lines, [{ key: lineKey('cay', 3000), itemId: 'cay', name: 'Çay', price: 30, qty: 2 }]);
  assert.equal(b['s-4'].openedAt, T0);
});

test('addItem: fiyat değişince ayrı satır', () => {
  const a = addItem(addItem({}, 's-1', cay, 1, T0), 's-1', { ...cay, price: 35 }, 1, T1);
  assert.equal(a['s-1'].lines.length, 2);
  assert.deepEqual(a['s-1'].lines.map((l) => l.price), [30, 35]);
});

test('changeQty: 0\'a inince satır, son satırda masa kalkar', () => {
  let o = addItem(addItem({}, 's-1', cay, 1, T0), 's-1', kahve, 1, T0);
  const kc = lineKey('cay', 3000);
  o = changeQty(o, 's-1', kc, 1);
  assert.equal(o['s-1'].lines[0].qty, 2);
  o = changeQty(changeQty(o, 's-1', kc, -1), 's-1', kc, -1);
  assert.deepEqual(o['s-1'].lines.map((l) => l.itemId), ['kahve']);
  o = removeLine(o, 's-1', lineKey('kahve', 9000));
  assert.equal(o['s-1'], undefined);
});

test('moveTable: boşa taşı; doluya birleştir, openedAt erken olan', () => {
  let o = addItem({}, 's-1', cay, 2, T1);
  o = moveTable(o, 's-1', 's-5');
  assert.equal(o['s-1'], undefined);
  assert.equal(o['s-5'].lines[0].qty, 2);
  o = addItem(o, 'b-1', cay, 1, T0);
  o = addItem(o, 'b-1', kahve, 1, T0);
  o = moveTable(o, 's-5', 'b-1');
  assert.equal(o['s-5'], undefined);
  assert.equal(o['b-1'].openedAt, T0);
  assert.deepEqual(o['b-1'].lines.map((l) => [l.itemId, l.qty]), [['cay', 3], ['kahve', 1]]);
});

test('moveTable: kaynak boş/aynı masa → hata', () => {
  assert.throws(() => moveTable({}, 's-1', 's-2'), /Taşınacak masada sipariş yok/);
  assert.throws(() => moveTable(addItem({}, 's-1', cay, 1, T0), 's-1', 's-1'), /aynı masa/);
});

test('tableTotal kuruş: 3 × 33.33 = 9999; 0.1 + 0.2 → 30', () => {
  const a = addItem({}, 's-1', { id: 'x', name: 'X', price: 33.33 }, 3, T0);
  assert.equal(tableTotal(a['s-1']), 9999);
  const b = addItem(addItem({}, 's-1', { id: 'a', name: 'A', price: 0.1 }, 1, T0), 's-1', { id: 'b', name: 'B', price: 0.2 }, 1, T0);
  assert.equal(tableTotal(b['s-1']), 30);
  assert.equal(kurus(104.5), 10450);
});

test('mergeLines ve restoreLines doluya birleştirir', () => {
  const l1 = addItem({}, 's-1', cay, 1, T0)['s-1'].lines;
  const l2 = addItem(addItem({}, 's-1', kahve, 1, T0), 's-1', cay, 2, T0)['s-1'].lines;
  assert.deepEqual(mergeLines(l1, l2).map((l) => [l.itemId, l.qty]), [['cay', 3], ['kahve', 1]]);
  let o = addItem({}, 's-2', kahve, 1, T1);
  o = restoreLines(o, 's-2', l1, T0);
  assert.equal(o['s-2'].openedAt, T0);
  assert.deepEqual(o['s-2'].lines.map((l) => [l.itemId, l.qty]), [['kahve', 1], ['cay', 1]]);
  o = restoreLines(o, 's-3', l1, T0);
  assert.equal(o['s-3'].lines[0].qty, 1);
});

test('normalizeSettings sınırlar', () => {
  assert.deepEqual(normalizeSettings({}), { salon: 20, garden: 0 });
  assert.deepEqual(normalizeSettings({ salon: -1, garden: 500 }), { salon: 0, garden: 200 });
  assert.deepEqual(normalizeSettings({ salon: '7', garden: '2.6' }), { salon: 7, garden: 2 });
  assert.deepEqual(normalizeSettings(null), { salon: 20, garden: 0 });
});

test('businessDayOf panelde sunucuyla aynı sonucu verir', async () => {
  const { businessDayOf } = await import('../public/shared/tabs-logic.mjs');
  const { businessDay } = await import('../netlify/lib/time.mjs');
  for (const iso of ['2026-12-04T21:30:00Z', '2026-12-05T01:59:00Z', '2026-12-05T02:00:00Z', '2026-12-31T23:00:00Z']) {
    assert.equal(businessDayOf(Date.parse(iso)), businessDay(new Date(iso)), iso);
  }
});

test('openTablesSummary: sıralı kısa ve uzun özet', async () => {
  const { openTablesSummary } = await import('../public/shared/tabs-logic.mjs');
  const t = { openedAt: 'x', lines: [{ qty: 1 }] };
  const pick = (o) => { const r = openTablesSummary(o); return { count: r.count, short: r.short, full: r.full }; };
  assert.deepEqual(pick({}), { count: 0, short: '', full: '' });
  assert.deepEqual(pick({ 's-7': t, 's-4': t }), { count: 2, short: '4 · 7', full: 'Açık: Masa 4, Masa 7' });
  assert.deepEqual(pick({ 'b-2': t, 's-10': t, 's-2': t }), { count: 3, short: '2 · 10 · B2', full: 'Açık: Masa 2, Masa 10, Bahçe 2' });
  const many = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`s-${n}`, t]));
  assert.equal(openTablesSummary(many).short, '1 · 2 · 3 · 4 +3');
});

test('openTablesSummary fiş satırları: etiket, tutar (kuruş) ve toplam', async () => {
  const { openTablesSummary } = await import('../public/shared/tabs-logic.mjs');
  const t = (price, qty) => ({ openedAt: 'x', lines: [{ key: 'a@1', price, qty }] });
  const sum = openTablesSummary({ 's-7': t(33.33, 3), 'b-1': t(10, 1), 's-4': t(100, 1) });
  assert.deepEqual(sum.items, [
    { id: 's-4', label: 'Masa 4', total: 10000 },
    { id: 's-7', label: 'Masa 7', total: 9999 },
    { id: 'b-1', label: 'Bahçe 1', total: 1000 },
  ]);
  assert.equal(sum.total, 20999);
});

const waffle = { id: 'waffle', name: 'Waffle', price: 270 };

test('repriceOne: çok adetli satırdan tek adet yeni fiyata ayrılır', () => {
  const a = addItem(addItem({}, 's-1', waffle, 1, T0), 's-1', waffle, 1, T0);
  const b = repriceOne(a, 's-1', lineKey('waffle', 27000), 10);
  assert.equal(a['s-1'].lines.length, 1);
  assert.deepEqual(b['s-1'].lines.map((l) => [l.price, l.qty, l.key]), [[270, 1, 'waffle@27000'], [280, 1, 'waffle@28000']]);
  assert.equal(b['s-1'].lines[1].base, 270);
  assert.equal(lineName(b['s-1'].lines[1]), 'Waffle (+10)');
  assert.equal(lineName(b['s-1'].lines[0]), 'Waffle');
  assert.equal(tableTotal(b['s-1']), 55000);
});

test('repriceOne: tek adet yerinde değişir, ardışık adımlar birikir, menü fiyatına dönünce birleşir', () => {
  let o = addItem({}, 's-1', waffle, 1, T0);
  o = repriceOne(o, 's-1', 'waffle@27000', 10);
  o = repriceOne(o, 's-1', 'waffle@28000', 10);
  o = repriceOne(o, 's-1', 'waffle@29000', 10);
  assert.deepEqual(o['s-1'].lines.map((l) => [l.price, l.qty]), [[300, 1]]);
  assert.equal(lineName(o['s-1'].lines[0]), 'Waffle (+30)');
  o = addItem(o, 's-1', waffle, 1, T1);
  o = repriceOne(o, 's-1', 'waffle@27000', -10);
  assert.equal(lineName(o['s-1'].lines[1]), 'Waffle (−10)');
  o = repriceOne(o, 's-1', 'waffle@26000', 10);
  assert.deepEqual(o['s-1'].lines.map((l) => [l.price, l.qty, 'base' in l]), [[300, 1, true], [270, 1, false]]);
});

test('repriceOne: 0 olabilir, altı ve bilinmeyen satır hata', () => {
  let o = addItem({}, 's-1', { id: 'su', name: 'Su', price: 10 }, 1, T0);
  o = repriceOne(o, 's-1', 'su@1000', -10);
  assert.equal(o['s-1'].lines[0].price, 0);
  assert.throws(() => repriceOne(o, 's-1', 'su@0', -10), /0/);
  assert.throws(() => repriceOne(o, 's-1', 'yok@1', 10), /satır/);
});

test('repriceOne: birden çok adet tek seferde, 10\'un katı fark; adet satırdakinden fazla olamaz', () => {
  let o = {};
  for (let i = 0; i < 3; i++) o = addItem(o, 's-1', waffle, 1, T0);
  o = repriceOne(o, 's-1', 'waffle@27000', 30, 2);
  assert.deepEqual(o['s-1'].lines.map((l) => [lineName(l), l.price, l.qty]), [['Waffle', 270, 1], ['Waffle (+30)', 300, 2]]);
  o = repriceOne(o, 's-1', 'waffle@30000', -30, 2);
  assert.deepEqual(o['s-1'].lines.map((l) => [l.price, l.qty]), [[270, 3]]);
  assert.throws(() => repriceOne(o, 's-1', 'waffle@27000', 10, 4), /adet/);
  assert.throws(() => repriceOne(o, 's-1', 'waffle@27000', 10, 0), /adet/);
});

test('groupLines: aynı ürünün satırları ilk göründüğü yerde alt alta, menü fiyatı önce', () => {
  const lines = [
    { key: 'w@30000', itemId: 'w', price: 300, base: 270, qty: 1 },
    { key: 'cay@3000', itemId: 'cay', price: 30, qty: 2 },
    { key: 'w@27000', itemId: 'w', price: 270, qty: 1 },
    { key: 'w@28000', itemId: 'w', price: 280, base: 270, qty: 1 },
  ];
  assert.deepEqual(groupLines(lines).map((l) => l.key), ['w@27000', 'w@28000', 'w@30000', 'cay@3000']);
  assert.equal(lines[0].key, 'w@30000');
});
