import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import campaigns from '../netlify/functions/campaigns.mjs';
import events from '../netlify/functions/events.mjs';
import { setup } from './helpers/env.mjs';

const at = (iso) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); };
test.afterEach(() => mock.timers.reset());

const req = (url, method = 'GET', headers = {}, body) => new Request(`http://x${url}`, {
  method,
  headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});
const items = async (res) => (await res.json()).items;

test('kampanya: süresi geçen herkese açık GET\'te yok, auth GET\'te var', async () => {
  at('2026-12-01T12:00:00Z'); // oturum anahtarı sahte saatle üretilsin
  const { auth } = setup();
  const put = await campaigns(req('/api/campaigns', 'PUT', auth, { items: [
    { title: 'Bitti', endDate: '2026-11-30' },
    { title: 'Sürüyor', endDate: '2026-12-01' },
  ] }));
  assert.equal(put.status, 200);
  assert.deepEqual((await items(await campaigns(req('/api/campaigns')))).map((c) => c.title), ['Sürüyor']);
  assert.deepEqual((await items(await campaigns(req('/api/campaigns', 'GET', auth)))).map((c) => c.title), ['Bitti', 'Sürüyor']);
});

test('etkinlik: bitişsiz 23:00 etkinliği gece 01:00\'de görünür, 05:00\'te görünmez', async () => {
  at('2026-12-04T12:00:00Z');
  const { auth } = setup();
  await events(req('/api/events', 'PUT', auth, { items: [{ title: 'Türkü gecesi', date: '2026-12-04', time: '23:00' }] }));
  at('2026-12-04T22:00:00Z'); // İstanbul 01:00
  assert.equal((await items(await events(req('/api/events')))).length, 1);
  at('2026-12-05T02:00:00Z'); // İstanbul 05:00
  assert.equal((await items(await events(req('/api/events')))).length, 0);
});

test('PUT oturumsuz → 401', async () => {
  setup();
  const res = await campaigns(req('/api/campaigns', 'PUT', {}, { items: [] }));
  assert.equal(res.status, 401);
});

test('PUT geçersiz (başlık boş) → 400 ve mesaj', async () => {
  const { auth } = setup();
  const res = await events(req('/api/events', 'PUT', auth, { items: [{ title: '', date: '2026-12-04', time: '21:00' }] }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /başlığı boş/);
});

test('PUT kaldırılan kampanyanın görseli silinir', async () => {
  const { fake, auth } = setup();
  const img = 'c'.repeat(24);
  await fake.set(`img/${img}`, new Uint8Array([1]));
  await campaigns(req('/api/campaigns', 'PUT', auth, { items: [{ title: 'A', endDate: '2030-01-01', image: img }] }));
  assert.ok(fake._keys().includes(`img/${img}`));
  await campaigns(req('/api/campaigns', 'PUT', auth, { items: [] }));
  assert.ok(!fake._keys().includes(`img/${img}`));
});

test('belge yokken GET → items []', async () => {
  setup();
  assert.deepEqual(await items(await campaigns(req('/api/campaigns'))), []);
  assert.deepEqual(await items(await events(req('/api/events'))), []);
});
