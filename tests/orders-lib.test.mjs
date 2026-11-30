import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFeatures, newToken, TOKEN_RE, freeCount, buildOrder, findTableByToken, createRequest, listIds,
} from '../netlify/lib/orders.mjs';
import { store } from '../netlify/lib/store.mjs';
import { setup } from './helpers/env.mjs';

const menu = { categories: [{ items: [
  { id: 'cay', name: 'Çay', price: 15, available: true },
  { id: 'tost', name: 'Tost', price: 120, available: false },
] }] };

test('normalizeFeatures varsayılan kapalı', () => {
  assert.deepEqual(normalizeFeatures(null), { freeTables: false, tableOrders: false });
  assert.deepEqual(normalizeFeatures({ freeTables: true, tableOrders: 'x' }), { freeTables: true, tableOrders: false });
});

test('newToken 22 karakter base64url ve benzersiz', () => {
  const all = new Set(Array.from({ length: 100 }, newToken));
  assert.equal(all.size, 100);
  for (const t of all) assert.match(t, TOKEN_RE);
});

test('freeCount: satırı olan açık masa dolu, boş kayıt boş', () => {
  const open = { 's-1': { lines: [{ qty: 1 }] }, 's-2': { lines: [] }, 's-9': { lines: [{ qty: 1 }] } };
  assert.deepEqual(freeCount({ salon: 3, garden: 1 }, open), { free: 3, total: 4 });
  assert.deepEqual(freeCount({ salon: 2, garden: 0 }, null), { free: 2, total: 2 });
});

test('buildOrder: fiyat ve ad menüden, istemcinin fiyatı yok sayılır', () => {
  const o = buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 2, price: 1, name: 'X' }], note: ' şekersiz ' }, menu);
  assert.deepEqual(o.lines, [{ itemId: 'cay', name: 'Çay', price: 15, qty: 2 }]);
  assert.equal(o.total, 3000);
  assert.equal(o.note, 'şekersiz');
  assert.throws(() => buildOrder({ kind: 'order', lines: [{ itemId: 'tost', qty: 1 }] }, menu), /satışta değil/);
  assert.throws(() => buildOrder({ kind: 'order', lines: [{ itemId: 'yok', qty: 1 }] }, menu), /satışta değil/);
  assert.throws(() => buildOrder({ kind: 'order', lines: [] }, menu), /en az bir ürün/);
  assert.throws(() => buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 21 }] }, menu), /adet/i);
  assert.throws(() => buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 1.5 }] }, menu), /adet/i);
  assert.throws(() => buildOrder({ kind: 'order', lines: Array(16).fill({ itemId: 'cay', qty: 1 }) }, menu), /en fazla 15/);
  assert.deepEqual(buildOrder({ kind: 'waiter', note: 'x' }, menu), { kind: 'waiter', lines: [], note: '', total: 0 });
  assert.equal(buildOrder({ kind: 'bill' }, menu).kind, 'bill');
  assert.throws(() => buildOrder({ kind: 'x' }, menu), /Geçersiz istek/);
  assert.equal(buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 1 }], note: 'a'.repeat(200) }, menu).note.length, 120);
});

test('buildOrder: aynı ürün iki satır → adetler birleşir', () => {
  const o = buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 1 }, { itemId: 'cay', qty: 2 }] }, menu);
  assert.deepEqual(o.lines, [{ itemId: 'cay', name: 'Çay', price: 15, qty: 3 }]);
  assert.throws(() => buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 15 }, { itemId: 'cay', qty: 6 }] }, menu), /adet/i);
});

test('findTableByToken: masa sayısı azalınca eski kod geçersiz', () => {
  const t = 'A'.repeat(22);
  const tokens = { 's-5': t };
  assert.equal(findTableByToken(tokens, { salon: 5, garden: 0 }, t), 's-5');
  assert.equal(findTableByToken(tokens, { salon: 4, garden: 0 }, t), null);
  assert.equal(findTableByToken(tokens, { salon: 5, garden: 0 }, 'bozuk'), null);
  assert.equal(findTableByToken(null, { salon: 5, garden: 0 }, t), null);
});

test('createRequest: kayıt + liste + rev', async () => {
  setup();
  const st = store();
  const r = await createRequest(st, { table: 's-4', kind: 'order', lines: [{ itemId: 'cay', name: 'Çay', price: 15, qty: 2 }], note: '', total: 3000 });
  assert.match(r.id, /^\d{14}-[a-f0-9]{6}$/);
  assert.equal(r.label, 'Masa 4');
  assert.equal(r.status, 'new');
  assert.deepEqual(await st.get(`orders/${r.id}`, { type: 'json' }), r);
  assert.deepEqual(await listIds(st), [r.id]);
  const rev1 = await st.get('orders/rev', { type: 'json' });
  assert.equal(typeof rev1, 'string');
  await createRequest(st, { table: 'b-1', kind: 'waiter', lines: [], note: '', total: 0 });
  assert.notEqual(await st.get('orders/rev', { type: 'json' }), rev1);
  await st.setJSON('orders/rev', 'x');
  await st.setJSON(`orderclaim/${r.id}`, 'approve');
  assert.equal((await listIds(st)).length, 2); // rev ve sahiplenme anahtarları sayılmaz
});
