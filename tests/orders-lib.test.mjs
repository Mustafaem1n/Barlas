import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFeatures, newToken, TOKEN_RE, freeCount, buildOrder, findTableByToken, createRequest, listIds,
  normalizeCustomer, normalizePhones, activePhone,
} from '../netlify/lib/orders.mjs';
import { store } from '../netlify/lib/store.mjs';
import { setup } from './helpers/env.mjs';

const menu = { categories: [{ items: [
  { id: 'cay', name: 'Çay', price: 15, available: true },
  { id: 'tost', name: 'Tost', price: 120, available: false },
] }] };

test('normalizeFeatures varsayılan kapalı', () => {
  assert.deepEqual(normalizeFeatures(null), { freeTables: false, tableOrders: false, delivery: false });
  assert.deepEqual(normalizeFeatures({ freeTables: true, tableOrders: 'x', delivery: true }), { freeTables: true, tableOrders: false, delivery: true });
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

test('buildOrder: paket siparişi satırları doğrular', () => {
  const o = buildOrder({ kind: 'delivery', lines: [{ itemId: 'cay', qty: 3 }], note: ' zil bozuk ' }, menu);
  assert.equal(o.kind, 'delivery');
  assert.equal(o.total, 4500);
  assert.equal(o.note, 'zil bozuk');
  assert.throws(() => buildOrder({ kind: 'delivery', lines: [] }, menu), /en az bir ürün/);
});

test('normalizeCustomer: zorunlu alanlar ve sınırlar', () => {
  const c = normalizeCustomer({ name: '  Ali  Veli ', phone: '0 (532) 111-22-33', address: ' Cumhuriyet Mah. 5. Sok. No 3 ' });
  assert.deepEqual(c, { name: 'Ali Veli', phone: '05321112233', address: 'Cumhuriyet Mah. 5. Sok. No 3' });
  assert.equal(normalizeCustomer({ name: 'Ali', phone: '+90 532 111 22 33', address: 'x'.repeat(10) }).phone, '+905321112233');
  assert.throws(() => normalizeCustomer(null), /Adınızı/);
  assert.throws(() => normalizeCustomer({ name: 'A', phone: '05321112233', address: 'x'.repeat(10) }), /Adınızı/);
  assert.throws(() => normalizeCustomer({ name: 'Ali', phone: '12345', address: 'x'.repeat(10) }), /telefon/);
  assert.equal(normalizeCustomer({ name: 'Ali', phone: '05321112233', address: 'Camii karşısı' }).address, 'Camii karşısı');
  assert.equal(normalizeCustomer({ name: 'Ali', phone: '05321112233', address: 'PTT' }).address, 'PTT');
  assert.throws(() => normalizeCustomer({ name: 'Ali', phone: '05321112233', address: 'ab' }), /adres/);
  assert.throws(() => normalizeCustomer({ name: 'Ali', phone: '05321112233', address: '   ' }), /adres/);
  assert.throws(() => normalizeCustomer({ name: 'Ali', phone: '05321112233', address: 'x'.repeat(301) }), /adres/);
  assert.throws(() => normalizeCustomer({ name: 'x'.repeat(41), phone: '05321112233', address: 'x'.repeat(10) }), /Adınızı/);
});

test('normalizePhones: en çok 10 kişi, geçersizler atılır, seçim sınırda', () => {
  assert.deepEqual(normalizePhones(null), { people: [], active: -1 });
  const p = normalizePhones({ people: [
    { name: ' Ahmet ', phone: '0532 111 22 33' }, { name: '', phone: '05321112233' }, { name: 'Kısa', phone: '12' }, { name: 'Mehmet', phone: '0541 000 00 00' },
  ], active: 3 }); // panelde 4. satır (Mehmet) seçili
  assert.deepEqual(p.people, [{ name: 'Ahmet', phone: '0532 111 22 33' }, { name: 'Mehmet', phone: '0541 000 00 00' }]);
  assert.equal(p.active, 1);
  assert.equal(normalizePhones({ people: p.people, active: 5 }).active, -1);
  assert.equal(normalizePhones({ people: p.people, active: '0' }).active, -1);
  const many = Array.from({ length: 14 }, (_, i) => ({ name: `K${i}`, phone: '05321112233' }));
  assert.equal(normalizePhones({ people: many, active: 0 }).people.length, 10);
});

test('activePhone: seçili kişi ya da null', () => {
  assert.equal(activePhone(null), null);
  assert.equal(activePhone({ people: [{ name: 'A', phone: '05321112233' }], active: -1 }), null);
  assert.deepEqual(activePhone({ people: [{ name: 'A', phone: '05321112233' }], active: 0 }), { name: 'A', phone: '05321112233' });
});

test('createRequest: paket kaydı müşteri ve etiket taşır', async () => {
  setup();
  const st = store();
  const customer = { name: 'Ali', phone: '05321112233', address: 'Cumhuriyet Mah. No 3' };
  const rec = await createRequest(st, { table: 'paket', label: 'Paket — Ali', kind: 'delivery', lines: [], note: '', total: 0, customer });
  assert.equal(rec.label, 'Paket — Ali');
  assert.deepEqual(rec.customer, customer);
  const masa = await createRequest(st, { table: 's-1', kind: 'waiter', lines: [], note: '', total: 0 });
  assert.equal(masa.label, 'Masa 1');
  assert.equal('customer' in masa, false);
});

test('normalizePhones: seçim, atılan satırlardan sonra da aynı kişiyi gösterir', () => {
  const people = [{ name: 'A', phone: '05321112233' }, { name: '', phone: '' }, { name: 'C', phone: '05331112233' }, { name: 'D', phone: '05341112233' }];
  assert.deepEqual(activePhone({ people, active: 2 }), { name: 'C', phone: '05331112233' });
  assert.equal(normalizePhones({ people, active: 1 }).active, -1); // seçilen satır geçersizdi
});
