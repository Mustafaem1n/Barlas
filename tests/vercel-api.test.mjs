// Vercel giriş dosyaları (api/*) Redis deposuyla uçtan uca çalışıyor mu?
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFakeRedisFetch } from './helpers/fake-redis.mjs';
import { __setStore } from '../netlify/lib/store.mjs';

const fake = createFakeRedisFetch();
process.env.UPSTASH_REDIS_REST_URL = 'https://r.example';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
process.env.ADMIN_USER = 'test';
process.env.ADMIN_PASSWORD = 'test';
globalThis.fetch = fake.fetch;
__setStore(null);

const B = 'https://barlas.vercel.app';
const api = async (name) => import(`../api/${name}.js`);

async function login() {
  const { POST } = await api('login');
  const res = await POST(new Request(`${B}/api/login`, { method: 'POST', body: JSON.stringify({ username: 'test', password: 'test' }), headers: { 'Content-Type': 'application/json' } }));
  return { Authorization: `Bearer ${(await res.json()).token}` };
}

test('vercel: menü kaydet → herkese açık GET aynı menüyü döner (Redis)', async () => {
  const auth = await login();
  const { PUT, GET } = await api('menu');
  const menu = { cafe: { name: 'Barlas' }, categories: [{ name: 'Sıcak', items: [{ id: 'cay', name: 'Çay', price: 30 }] }] };
  assert.equal((await PUT(new Request(`${B}/api/menu`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(menu) }))).status, 200);
  const got = await (await GET(new Request(`${B}/api/menu`))).json();
  assert.equal(got.menu.categories[0].items[0].name, 'Çay');
  assert.ok([...fake.db.keys()].includes('d:menu'));
});

test('vercel: fotoğraf yükle → /api/image?id= ile aynı baytlar', async () => {
  const auth = await login();
  const { POST, GET } = await api('image');
  const bytes = new Uint8Array([9, 8, 7, 255]);
  const up = await POST(new Request(`${B}/api/image`, { method: 'POST', headers: { ...auth, 'Content-Type': 'image/webp' }, body: bytes }));
  const { id } = await up.json();
  const res = await GET(new Request(`${B}/api/image?id=${id}`));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/webp');
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes);
});

test('vercel: adisyon alt yolları (paid, settings) doğru işleyiciye gider', async () => {
  const auth = await login();
  const tabs = await api('tabs/index');
  const paid = await api('tabs/paid');
  const settings = await api('tabs/settings');
  const r = await tabs.POST(new Request(`${B}/api/tabs`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'add', table: 's-1', itemId: 'cay', opId: 'v1' }) }));
  assert.equal(r.status, 200);
  await tabs.POST(new Request(`${B}/api/tabs`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'pay', table: 's-1', opId: 'v2' }) }));
  const p = await (await paid.GET(new Request(`${B}/api/tabs/paid`, { headers: auth }))).json();
  assert.equal(p.items.length, 1);
  assert.equal(p.total, 3000);
  const s = await settings.PUT(new Request(`${B}/api/tabs/settings`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ salon: 12, garden: 1 }) }));
  assert.deepEqual((await s.json()).settings, { salon: 12, garden: 1 });
});

test('vercel: talep formu IP\'yi x-forwarded-for başlığından alır (hız sınırı)', async () => {
  const { POST } = await api('requests');
  const body = JSON.stringify({ type: 'Düğün', date: '2099-01-01', duration: '4 saat', phone: '05321234567', consent: true });
  const send = () => POST(new Request(`${B}/api/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '5.5.5.5, 10.0.0.1' }, body }));
  for (let i = 0; i < 5; i++) assert.equal((await send()).status, 201);
  assert.equal((await send()).status, 429);
  const other = await POST(new Request(`${B}/api/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '6.6.6.6' }, body }));
  assert.equal(other.status, 201);
});

test('vercel.json: /admin ve /img yönlendirmeleri, çıktı klasörü public', () => {
  const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(cfg.outputDirectory, 'public');
  const r = Object.fromEntries(cfg.rewrites.map((x) => [x.source, x.destination]));
  assert.equal(r['/admin'], '/admin.html');
  assert.equal(r['/img/:id'], '/api/image?id=:id');
});

test('vercel: /api/table herkese açık, kapalıyken enabled false', async () => {
  const { GET } = await api('table');
  const res = await GET(new Request(`${B}/api/table`));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { enabled: false });
});

test('vercel: /api/orders girişli, özellik ayarı kaydedilir', async () => {
  const auth = await login();
  const { POST, GET } = await api('orders');
  assert.equal((await GET(new Request(`${B}/api/orders`))).status, 401);
  const res = await POST(new Request(`${B}/api/orders`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'features', freeTables: true }) }));
  assert.deepEqual((await res.json()).features, { freeTables: true, tableOrders: false, delivery: false });
});
