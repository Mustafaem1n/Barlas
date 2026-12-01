import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/orders.mjs';
import { createRequest, bumpRev } from '../netlify/lib/orders.mjs';
import { setup } from './helpers/env.mjs';
import { createToken } from '../netlify/lib/auth.mjs';

const at = (iso) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); };
test.afterEach(() => mock.timers.reset());

const call = (auth, method, { query = '', body } = {}) => handler(new Request(`http://x/api/orders${query}`, {
  method, headers: { ...auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}), { ip: '1' });
const act = async (auth, body) => {
  const res = await call(auth, 'POST', { body });
  return { status: res.status, data: await res.json() };
};

const CAY = { itemId: 'cay', name: 'Çay', price: 15, qty: 2 };

async function seed(fake) {
  await fake.setJSON('tabs/settings', { salon: 5, garden: 1 });
  await fake.setJSON('menu', { cafe: {}, categories: [{ name: 'S', items: [{ id: 'cay', name: 'Çay', price: 15 }] }] });
  return createRequest(fake, { table: 's-4', kind: 'order', lines: [CAY], note: 'şekersiz', total: 3000 });
}

test('girişsiz 401', async () => {
  setup();
  assert.equal((await call({}, 'GET')).status, 401);
  assert.equal((await call({}, 'POST', { body: { action: 'features', tableOrders: true } })).status, 401);
});

test('rev değişmediyse yalnızca {rev}; değiştiyse items + features', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  const full = await (await call(auth, 'GET', { query: '?rev=0' })).json();
  assert.equal(full.rev, await fake.get('orders/rev', { type: 'json' }));
  assert.deepEqual(full.features, { freeTables: false, tableOrders: false, delivery: false });
  assert.deepEqual(full.items.map((i) => i.id), [rec.id]);
  assert.deepEqual(await (await call(auth, 'GET', { query: `?rev=${full.rev}` })).json(), { rev: full.rev });
});

test('onay: satırlar masanın adisyonuna eklenir, durum approved, rev artar', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  await fake.setJSON('tabs/open', { 's-4': { openedAt: '2026-12-01T18:00:00.000Z', lines: [{ key: 'cay@1500', itemId: 'cay', name: 'Çay', price: 15, qty: 1 }] } });
  const revBefore = await fake.get('orders/rev', { type: 'json' });
  const r = await act(auth, { action: 'approve', id: rec.id });
  assert.equal(r.status, 200);
  assert.equal(r.data.item.status, 'approved');
  assert.ok(r.data.item.decidedAt);
  const open = await fake.get('tabs/open', { type: 'json' });
  assert.equal(open['s-4'].lines.length, 1);
  assert.equal(open['s-4'].lines[0].qty, 3);
  assert.deepEqual(r.data.open, open);
  assert.notEqual(await fake.get('orders/rev', { type: 'json' }), revBefore);
});

test('ikinci onay 409, adisyonda ürün bir kez', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  await act(auth, { action: 'approve', id: rec.id });
  const again = await act(auth, { action: 'approve', id: rec.id });
  assert.equal(again.status, 409);
  assert.equal(again.data.error, 'Bu istek zaten işlendi');
  assert.equal((await fake.get('tabs/open', { type: 'json' }))['s-4'].lines[0].qty, 2);
  assert.equal((await act(auth, { action: 'reject', id: rec.id })).status, 409);
});

test('ürün menüden silinmiş olsa da kayıttaki ad/fiyatla eklenir', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  await fake.setJSON('menu', { cafe: {}, categories: [] });
  assert.equal((await act(auth, { action: 'approve', id: rec.id })).status, 200);
  const line = (await fake.get('tabs/open', { type: 'json' }))['s-4'].lines[0];
  assert.equal(line.name, 'Çay');
  assert.equal(line.price, 15);
});

test('masa artık yoksa onay 409', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  await fake.setJSON('tabs/settings', { salon: 3, garden: 0 });
  const r = await act(auth, { action: 'approve', id: rec.id });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /Masa 4 artık yok/);
});

test('reject → rejected, adisyona dokunmaz; done yalnızca waiter/bill için', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  assert.equal((await act(auth, { action: 'done', id: rec.id })).status, 400);
  const r = await act(auth, { action: 'reject', id: rec.id });
  assert.equal(r.data.item.status, 'rejected');
  assert.equal(await fake.get('tabs/open', { type: 'json' }), null);
  const call2 = await createRequest(fake, { table: 'b-1', kind: 'waiter', lines: [], note: '', total: 0 });
  assert.equal((await act(auth, { action: 'approve', id: call2.id })).status, 400);
  assert.equal((await act(auth, { action: 'done', id: call2.id })).data.item.status, 'done');
  assert.equal((await act(auth, { action: 'done', id: '20260101000000-zzzzzz' })).status, 404);
});

test('features kaydedilir ve normalize edilir', async () => {
  const { fake, auth } = setup();
  const r = await act(auth, { action: 'features', freeTables: true, tableOrders: 'evet' });
  assert.deepEqual(r.data.features, { freeTables: true, tableOrders: false, delivery: false });
  assert.deepEqual(await fake.get('features', { type: 'json' }), { freeTables: true, tableOrders: false, delivery: false });
});

test('tokens: eksik masalara kod üretir, mevcutları korur; renew yalnız o masayı değiştirir', async () => {
  const { fake, auth } = setup();
  await fake.setJSON('tabs/settings', { salon: 2, garden: 1 });
  await fake.setJSON('tables/tokens', { 's-1': 'A'.repeat(22) });
  const r = await act(auth, { action: 'tokens' });
  assert.deepEqual(Object.keys(r.data.tokens), ['s-1', 's-2', 'b-1']);
  assert.deepEqual(r.data.tokens['s-1'], { token: 'A'.repeat(22), label: 'Masa 1' });
  assert.equal(r.data.tokens['b-1'].label, 'Bahçe 1');
  const before = await fake.get('tables/tokens', { type: 'json' });
  const n = await act(auth, { action: 'renew', table: 's-2' });
  assert.equal(n.data.table, 's-2');
  assert.notEqual(n.data.token, before['s-2']);
  const after = await fake.get('tables/tokens', { type: 'json' });
  assert.equal(after['s-1'], before['s-1']);
  assert.equal(after['b-1'], before['b-1']);
  assert.equal((await act(auth, { action: 'renew', table: 's-9' })).status, 400);
});

test('24 saatten eski ve bekleyen olmayanlar GET sırasında silinir; bekleyen kalır', async () => {
  at('2026-12-01T18:00:00Z');
  const { fake, auth } = setup();
  const pending = await seed(fake);
  const old = await createRequest(fake, { table: 's-1', kind: 'bill', lines: [], note: '', total: 0 });
  await act(auth, { action: 'done', id: old.id });
  at('2026-12-02T18:00:01Z');
  const fresh = await createRequest(fake, { table: 's-2', kind: 'waiter', lines: [], note: '', total: 0 });
  const fresher = { Authorization: `Bearer ${createToken('test')}` }; // oturum 8 saatte düşer
  const data = await (await call(fresher, 'GET', { query: '?rev=0' })).json();
  assert.deepEqual(data.items.map((i) => i.id).sort(), [pending.id, fresh.id].sort());
  assert.equal(await fake.get(`orders/${old.id}`, { type: 'json' }), null);
  assert.equal(data.items[0].status, 'new');
});

test('bilinmeyen işlem 400', async () => {
  const { auth } = setup();
  assert.equal((await act(auth, { action: 'x' })).status, 400);
});

test('aynı anda gelen iki istek de panelde görünür (index ezilmez)', async () => {
  const { fake, auth } = setup();
  await seed(fake);
  await Promise.all([
    createRequest(fake, { table: 's-1', kind: 'waiter', lines: [], note: '', total: 0 }),
    createRequest(fake, { table: 's-2', kind: 'bill', lines: [], note: '', total: 0 }),
  ]);
  const data = await (await call(auth, 'GET', { query: '?rev=0' })).json();
  assert.deepEqual(data.items.map((i) => i.table).sort(), ['s-1', 's-2', 's-4']);
});

test('eşzamanlı iki değişiklik farklı rev üretir (panel ikinciyi kaçırmaz)', async () => {
  const { fake } = setup();
  const [a, b] = await Promise.all([bumpRev(fake), bumpRev(fake)]);
  assert.notEqual(a, b);
  assert.equal(await fake.get('orders/rev', { type: 'json' }), b);
});

test('aynı anda iki onay: biri 200, diğeri 409, adisyonda ürün bir kez', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  const results = await Promise.all([act(auth, { action: 'approve', id: rec.id }), act(auth, { action: 'approve', id: rec.id })]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await fake.get('tabs/open', { type: 'json' }))['s-4'].lines[0].qty, 2);
});

test('onay yarıda kaldıysa (durum yazılamadı) tekrar denemede ürün ikinci kez eklenmez', async () => {
  const { fake, auth } = setup();
  const rec = await seed(fake);
  await fake.setJSON(`orderclaim/${rec.id}`, 'approve'); // önceki deneme: sahiplenildi, adisyona eklendi, durum yazılamadı
  const r = await act(auth, { action: 'approve', id: rec.id });
  assert.equal(r.status, 409);
  assert.equal(await fake.get('tabs/open', { type: 'json' }), null);
  assert.equal((await fake.get(`orders/${rec.id}`, { type: 'json' })).status, 'approved');
});
