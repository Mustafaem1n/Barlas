import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/tabs.mjs';
import { setup } from './helpers/env.mjs';
import { lineKey } from '../public/shared/tabs-logic.mjs';

const at = (iso) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); };
test.afterEach(() => mock.timers.reset());

const menu = (overrides = {}) => ({
  cafe: { name: 'Barlas' },
  categories: [{ id: 'sicak', name: 'Sıcak', items: [
    { id: 'cay', name: 'Çay', price: 30, available: true, ...overrides.cay },
    { id: 'kahve', name: 'Türk Kahvesi', price: 90, available: true },
    { id: 'cookie', name: 'Cookie', price: 70, available: false },
  ] }],
});

const call = (auth, method, path, body) => handler(new Request(`http://x${path}`, {
  method,
  headers: { ...auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}));
const op = async (auth, body) => {
  const res = await call(auth, 'POST', '/api/tabs', body);
  return { status: res.status, data: await res.json() };
};

async function ready(iso = '2026-12-04T18:00:00Z') {
  at(iso);
  const env = setup();
  await env.fake.setJSON('menu', menu());
  return env;
}

test('oturumsuz → 401', async () => {
  await ready();
  assert.equal((await call({}, 'GET', '/api/tabs')).status, 401);
  assert.equal((await call({}, 'POST', '/api/tabs', { op: 'add', table: 's-1', itemId: 'cay' })).status, 401);
});

test('menü kaydedilmemişken add → 409', async () => {
  at('2026-12-04T18:00:00Z');
  const { auth } = setup();
  const r = await op(auth, { op: 'add', table: 's-1', itemId: 'cay' });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /önce menüyü/);
});

test('add yayındaki fiyatı kopyalar; fiyat değişince açık satır aynı, yeni ekleme ayrı satır', async () => {
  const { auth, fake } = await ready();
  let r = await op(auth, { op: 'add', table: 's-4', itemId: 'cay' });
  assert.equal(r.status, 200);
  assert.equal(r.data.open['s-4'].lines[0].price, 30);
  await fake.setJSON('menu', menu({ cay: { price: 35 } }));
  r = await op(auth, { op: 'add', table: 's-4', itemId: 'cay' });
  assert.deepEqual(r.data.open['s-4'].lines.map((l) => [l.price, l.qty]), [[30, 1], [35, 1]]);
  const state = await (await call(auth, 'GET', '/api/tabs')).json();
  assert.equal(state.open['s-4'].lines.length, 2);
  assert.deepEqual(state.settings, { salon: 20, garden: 0 });
  assert.equal(state.businessDay, '2026-12-04');
});

test('satışta olmayan ürün → 400', async () => {
  const { auth } = await ready();
  const r = await op(auth, { op: 'add', table: 's-1', itemId: 'cookie' });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /satışta değil/);
});

test('geçersiz masa / bilinmeyen işlem → 400', async () => {
  const { auth } = await ready();
  assert.match((await op(auth, { op: 'add', table: 's-21', itemId: 'cay' })).data.error, /Masa bulunamadı/);
  assert.match((await op(auth, { op: 'add', table: '../x', itemId: 'cay' })).data.error, /Masa bulunamadı/);
  assert.equal((await op(auth, { op: 'sil', table: 's-1' })).status, 400);
});

test('qty ve remove', async () => {
  const { auth } = await ready();
  await op(auth, { op: 'add', table: 's-1', itemId: 'cay' });
  const k = lineKey('cay', 3000);
  let r = await op(auth, { op: 'qty', table: 's-1', key: k, delta: 1 });
  assert.equal(r.data.open['s-1'].lines[0].qty, 2);
  assert.equal((await op(auth, { op: 'qty', table: 's-1', key: k, delta: 5 })).status, 400);
  r = await op(auth, { op: 'remove', table: 's-1', key: k });
  assert.equal(r.data.open['s-1'], undefined);
});

test('pay: 00:30 İstanbul\'da kapanan masa önceki iş gününe; paid GET toplamı kuruş', async () => {
  const { auth } = await ready('2026-12-04T18:00:00Z');
  await op(auth, { op: 'add', table: 's-4', itemId: 'cay' });
  await op(auth, { op: 'add', table: 's-4', itemId: 'kahve' });
  at('2026-12-04T21:30:00Z'); // 5 Aralık 00:30
  const r = await op(auth, { op: 'pay', table: 's-4' });
  assert.equal(r.status, 200);
  assert.equal(r.data.open['s-4'], undefined);
  assert.equal(r.data.record.day, '2026-12-04');
  assert.equal(r.data.record.total, 12000);
  assert.equal(r.data.record.label, 'Masa 4');
  assert.equal(r.data.record.openedAt, '2026-12-04T18:00:00.000Z');
  const paid = await (await call(auth, 'GET', '/api/tabs/paid')).json();
  assert.equal(paid.day, '2026-12-04');
  assert.equal(paid.total, 12000);
  assert.equal(paid.items.length, 1);
  const other = await (await call(auth, 'GET', '/api/tabs/paid?day=2026-12-05')).json();
  assert.equal(other.items.length, 0);
  assert.equal((await call(auth, 'GET', '/api/tabs/paid?day=../x')).status, 400);
});

test('pay boş masa → 400', async () => {
  const { auth } = await ready();
  assert.equal((await op(auth, { op: 'pay', table: 's-2' })).status, 400);
});

test('reopen: kayıt silinir, masa satırlarla açılır; dolu masaya birleşir', async () => {
  const { auth } = await ready();
  await op(auth, { op: 'add', table: 's-4', itemId: 'cay' });
  const { record } = (await op(auth, { op: 'pay', table: 's-4' })).data;
  await op(auth, { op: 'add', table: 's-4', itemId: 'cay' });
  const r = await op(auth, { op: 'reopen', day: record.day, id: record.id });
  assert.equal(r.status, 200);
  assert.equal(r.data.open['s-4'].lines[0].qty, 2);
  const paid = await (await call(auth, 'GET', `/api/tabs/paid?day=${record.day}`)).json();
  assert.equal(paid.items.length, 0);
  assert.equal((await op(auth, { op: 'reopen', day: record.day, id: record.id })).status, 404);
});

test('move: dolu hedefe birleştirir', async () => {
  const { auth } = await ready();
  await op(auth, { op: 'add', table: 's-1', itemId: 'cay' });
  await op(auth, { op: 'add', table: 's-2', itemId: 'cay' });
  await op(auth, { op: 'add', table: 's-2', itemId: 'kahve' });
  const r = await op(auth, { op: 'move', from: 's-1', to: 's-2' });
  assert.equal(r.data.open['s-1'], undefined);
  assert.deepEqual(r.data.open['s-2'].lines.map((l) => [l.itemId, l.qty]), [['cay', 2], ['kahve', 1]]);
  assert.match((await op(auth, { op: 'move', from: 's-1', to: 's-3' })).data.error, /sipariş yok/);
});

test('settings: azaltma açık masayı silecekse 409; değilse kaydeder', async () => {
  const { auth } = await ready();
  let res = await call(auth, 'PUT', '/api/tabs/settings', { salon: 10, garden: 3 });
  assert.deepEqual((await res.json()).settings, { salon: 10, garden: 3 });
  await op(auth, { op: 'add', table: 'b-2', itemId: 'cay' });
  res = await call(auth, 'PUT', '/api/tabs/settings', { salon: 10, garden: 1 });
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /Bahçe 2 masasında açık hesap var/);
  res = await call(auth, 'PUT', '/api/tabs/settings', { salon: 12, garden: 2 });
  assert.equal(res.status, 200);
  assert.deepEqual((await (await call(auth, 'GET', '/api/tabs')).json()).settings, { salon: 12, garden: 2 });
});

test('aynı opId ile tekrar gönderilen işlem bir kez uygulanır', async () => {
  const { auth } = await ready();
  const a = await op(auth, { op: 'add', table: 's-1', itemId: 'cay', opId: 'op-aaa-1' });
  const b = await op(auth, { op: 'add', table: 's-1', itemId: 'cay', opId: 'op-aaa-1' });
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(b.data.open['s-1'].lines[0].qty, 1);
  const c = await op(auth, { op: 'add', table: 's-1', itemId: 'cay', opId: 'op-aaa-2' });
  assert.equal(c.data.open['s-1'].lines[0].qty, 2);
});

test('pay: masa boşaltılırken hata olursa tekrar denemede ikinci kayıt oluşmaz', async () => {
  const { auth, fake } = await ready();
  await op(auth, { op: 'add', table: 's-4', itemId: 'cay' });
  const realSet = fake.setJSON;
  let failOnce = true;
  fake.setJSON = async (key, value) => {
    if (key === 'tabs/open' && failOnce) { failOnce = false; throw new Error('blob yazılamadı'); }
    return realSet(key, value);
  };
  await assert.rejects(() => op(auth, { op: 'pay', table: 's-4', opId: 'pay-1' }));
  const retry = await op(auth, { op: 'pay', table: 's-4', opId: 'pay-1' });
  assert.equal(retry.status, 200);
  const paid = await (await call(auth, 'GET', '/api/tabs/paid')).json();
  assert.equal(paid.items.length, 1);
  assert.equal(paid.total, 3000);
});

test('qty/remove bilinmeyen satır → 409', async () => {
  const { auth } = await ready();
  await op(auth, { op: 'add', table: 's-1', itemId: 'cay' });
  assert.equal((await op(auth, { op: 'qty', table: 's-1', key: 'cay@9999', delta: 1 })).status, 409);
  assert.equal((await op(auth, { op: 'remove', table: 's-1', key: 'yok@1' })).status, 409);
});

test('reopen: paket kaydı bir masaya geri açılamaz', async () => {
  const { fake, auth } = await ready();
  const id = '20261204210000-abcdef';
  await fake.setJSON(`tabs/paid/2026-12-04/${id}`, {
    id, table: 'paket', label: 'Paket — Ali', delivery: true, day: '2026-12-04', lines: [], total: 0,
    openedAt: '2026-12-04T18:00:00.000Z', closedAt: '2026-12-04T18:30:00.000Z',
  });
  const r = await op(auth, { op: 'reopen', day: '2026-12-04', id });
  assert.equal(r.status, 400);
  assert.equal(r.data.error, 'Paket siparişi geri alınamaz');
  assert.ok(await fake.get(`tabs/paid/2026-12-04/${id}`, { type: 'json' }));
});

test('price: tek adedin fiyatı 10 TL adımlarla değişir; geçersiz adım ve 0 altı → 400', async () => {
  const { auth } = await ready();
  await op(auth, { op: 'add', table: 's-1', itemId: 'cay' });
  await op(auth, { op: 'add', table: 's-1', itemId: 'cay' });
  let r = await op(auth, { op: 'price', table: 's-1', key: lineKey('cay', 3000), delta: 10 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.open['s-1'].lines.map((l) => [l.price, l.qty]), [[30, 1], [40, 1]]);
  assert.equal((await op(auth, { op: 'price', table: 's-1', key: lineKey('cay', 3000), delta: 5 })).status, 400);
  for (let i = 0; i < 3; i++) r = await op(auth, { op: 'price', table: 's-1', key: lineKey('cay', 3000 - i * 1000), delta: -10 });
  assert.equal(r.data.open['s-1'].lines[0].price, 0);
  assert.equal((await op(auth, { op: 'price', table: 's-1', key: lineKey('cay', 0), delta: -10 })).status, 400);
  assert.equal((await op(auth, { op: 'price', table: 's-1', key: 'cay@9999', delta: 10 })).status, 409);
});

test('price: count ile birden çok adet; fark 10\'un katı olmalı; count geçersizse 400', async () => {
  const { auth } = await ready();
  for (let i = 0; i < 3; i++) await op(auth, { op: 'add', table: 's-1', itemId: 'kahve' });
  let r = await op(auth, { op: 'price', table: 's-1', key: lineKey('kahve', 9000), delta: 30, count: 2 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.open['s-1'].lines.map((l) => [l.price, l.qty]), [[90, 1], [120, 2]]);
  assert.equal((await op(auth, { op: 'price', table: 's-1', key: lineKey('kahve', 9000), delta: 15 })).status, 400);
  assert.equal((await op(auth, { op: 'price', table: 's-1', key: lineKey('kahve', 9000), delta: 0 })).status, 400);
  assert.equal((await op(auth, { op: 'price', table: 's-1', key: lineKey('kahve', 9000), delta: 10, count: 2 })).status, 400);
  assert.equal((await op(auth, { op: 'price', table: 's-1', key: lineKey('kahve', 9000), delta: 10, count: 1.5 })).status, 400);
});
