import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/table.mjs';
import { setup } from './helpers/env.mjs';

const at = (iso) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); };
test.afterEach(() => mock.timers.reset());

const T4 = 'A'.repeat(22);
const T5 = 'B'.repeat(22);
const menu = { cafe: {}, categories: [{ name: 'Sıcak', items: [
  { id: 'cay', name: 'Çay', price: 15, available: true },
  { id: 'tost', name: 'Tost', price: 120, available: false },
] }] };

async function seed(fake, { features = { freeTables: true, tableOrders: true }, withMenu = true } = {}) {
  await fake.setJSON('features', features);
  await fake.setJSON('tabs/settings', { salon: 5, garden: 0 });
  await fake.setJSON('tables/tokens', { 's-4': T4, 's-5': T5 });
  if (withMenu) await fake.setJSON('menu', menu);
}

const get = (query = '') => handler(new Request(`http://x/api/table${query}`), { ip: '1.1.1.1' });
const post = (body) => handler(new Request('http://x/api/table', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}), { ip: '1.1.1.1' });
const order = (t = T4, lines = [{ itemId: 'cay', qty: 2, price: 1 }]) => post({ t, kind: 'order', lines });

test('boş masa: kapalıyken enabled false, açıkken sayı', async () => {
  const { fake } = setup();
  await seed(fake, { features: { freeTables: false, tableOrders: true } });
  assert.deepEqual(await (await get()).json(), { enabled: false });
  await fake.setJSON('features', { freeTables: true });
  await fake.setJSON('tabs/open', { 's-1': { lines: [{ qty: 1 }] } });
  assert.deepEqual(await (await get()).json(), { enabled: true, free: 4, total: 5 });
});

test('hiç ayar yoksa (ilk kurulum) boş masa kapalı', async () => {
  setup();
  const res = await get();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { enabled: false });
});

test('sipariş kapalı: GET ?t= enabled false, POST 403', async () => {
  const { fake } = setup();
  await seed(fake, { features: { freeTables: true, tableOrders: false } });
  assert.deepEqual(await (await get(`?t=${T4}`)).json(), { enabled: false });
  const res = await order();
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'Bu hizmet şu an kullanılamıyor');
  assert.equal(fake._keys().filter((k) => k.startsWith('orders/')).length, 0);
});

test('geçersiz kod: GET 404, POST 404', async () => {
  const { fake } = setup();
  await seed(fake);
  const g = await get(`?t=${'C'.repeat(22)}`);
  assert.equal(g.status, 404);
  assert.equal((await g.json()).error, 'Bu QR kodu geçersiz');
  assert.equal((await order('kısa')).status, 404);
});

test('geçerli kod: masa bilgisi', async () => {
  const { fake } = setup();
  await seed(fake);
  assert.deepEqual(await (await get(`?t=${T4}`)).json(), { enabled: true, table: 's-4', label: 'Masa 4' });
});

test('POST sipariş → 201, kayıt doğru masaya ve sunucu fiyatıyla', async () => {
  const { fake } = setup();
  await seed(fake);
  const res = await order();
  assert.equal(res.status, 201);
  const { id } = await res.json();
  const rec = await fake.get(`orders/${id}`, { type: 'json' });
  assert.equal(rec.table, 's-4');
  assert.deepEqual(rec.lines, [{ itemId: 'cay', name: 'Çay', price: 15, qty: 2 }]);
  assert.equal(rec.total, 3000);
  const bad = await order(T4, [{ itemId: 'tost', qty: 1 }]);
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /satışta değil/);
});

test('garson çağrısı ve hesap isteği', async () => {
  const { fake } = setup();
  await seed(fake);
  for (const kind of ['waiter', 'bill']) {
    const res = await post({ t: T5, kind });
    assert.equal(res.status, 201);
    const rec = await fake.get(`orders/${(await res.json()).id}`, { type: 'json' });
    assert.equal(rec.kind, kind);
    assert.equal(rec.table, 's-5');
  }
});

test('durum: kendi masasının isteği görünür, başka masanın kodu ile 404', async () => {
  const { fake } = setup();
  await seed(fake);
  const { id } = await (await order()).json();
  assert.deepEqual(await (await get(`?t=${T4}&id=${id}`)).json(), { status: 'new' });
  assert.equal((await get(`?t=${T5}&id=${id}`)).status, 404);
  assert.equal((await get(`?t=${T4}&id=../x`)).status, 404);
});

test('kod yenilenince eski kodla durum sorgusu 404', async () => {
  const { fake } = setup();
  await seed(fake);
  const { id } = await (await order()).json();
  await fake.setJSON('tables/tokens', { 's-4': 'D'.repeat(22), 's-5': T5 });
  assert.equal((await get(`?t=${T4}&id=${id}`)).status, 404);
  assert.deepEqual(await (await get(`?t=${'D'.repeat(22)}&id=${id}`)).json(), { status: 'new' });
});

test('masa sayısı azaltılınca eski masanın QR\'ı geçersiz', async () => {
  const { fake } = setup();
  await seed(fake);
  await fake.setJSON('tabs/settings', { salon: 4, garden: 0 });
  assert.equal((await get(`?t=${T5}`)).status, 404);
});

test('10 dakikada 9. POST → 429; 10 dk sonra tekrar 201', async () => {
  at('2026-12-01T18:00:00Z');
  const { fake } = setup();
  await seed(fake);
  for (let i = 0; i < 8; i++) assert.equal((await order()).status, 201);
  const res = await order();
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, 'Çok fazla istek gönderildi, biraz bekleyin');
  assert.equal((await order(T5)).status, 201); // başka masa etkilenmez
  at('2026-12-01T18:10:01Z');
  assert.equal((await order()).status, 201);
});

test('menü hiç kaydedilmemişse sipariş 409', async () => {
  const { fake } = setup();
  await seed(fake, { withMenu: false });
  const res = await order();
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'Menü henüz hazır değil');
});

test('bozuk JSON 400, desteklenmeyen yöntem 405', async () => {
  const { fake } = setup();
  await seed(fake);
  const res = await handler(new Request('http://x/api/table', { method: 'POST', body: '{' }), { ip: '1' });
  assert.equal(res.status, 400);
  assert.equal((await handler(new Request('http://x/api/table', { method: 'DELETE' }), {})).status, 405);
});
