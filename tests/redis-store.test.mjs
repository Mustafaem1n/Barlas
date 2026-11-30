import test from 'node:test';
import assert from 'node:assert/strict';
import { createRedisStore } from '../netlify/lib/redis-store.mjs';
import { createFakeRedisFetch } from './helpers/fake-redis.mjs';

const make = () => {
  const fake = createFakeRedisFetch();
  return { fake, st: createRedisStore({ url: 'https://r.example', token: 'test-token', fetch: fake.fetch }) };
};

test('redis: JSON yaz/oku, yoksa null', async () => {
  const { st } = make();
  assert.equal(await st.get('menu', { type: 'json' }), null);
  await st.setJSON('menu', { a: 1, ad: 'Çay' });
  assert.deepEqual(await st.get('menu', { type: 'json' }), { a: 1, ad: 'Çay' });
});

test('redis: ikili veri + metadata (fotoğraf)', async () => {
  const { st } = make();
  const bytes = new Uint8Array([0, 255, 10, 13, 200]);
  await st.set('img/abc', bytes.buffer, { metadata: { type: 'image/webp', uploadedAt: 'x' } });
  const got = await st.getWithMetadata('img/abc', { type: 'arrayBuffer' });
  assert.deepEqual(new Uint8Array(got.data), bytes);
  assert.deepEqual(got.metadata, { type: 'image/webp', uploadedAt: 'x' });
  assert.deepEqual((await st.getMetadata('img/abc')).metadata, { type: 'image/webp', uploadedAt: 'x' });
  assert.equal(await st.getWithMetadata('img/yok', { type: 'arrayBuffer' }), null);
  assert.equal(await st.getMetadata('img/yok'), null);
});

test('redis: list önekle, delete veri ve metadata\'yı siler', async () => {
  const { st, fake } = make();
  await st.setJSON('requests/1', { n: 1 });
  await st.setJSON('requests/2', { n: 2 });
  await st.setJSON('menu', {});
  await st.set('img/x', new Uint8Array([1]).buffer, { metadata: { type: 'image/png' } });
  assert.deepEqual((await st.list({ prefix: 'requests/' })).blobs.map((b) => b.key).sort(), ['requests/1', 'requests/2']);
  assert.deepEqual((await st.list({ prefix: 'img/' })).blobs.map((b) => b.key), ['img/x']);
  await st.delete('img/x');
  assert.equal(fake.db.size, 3);
});

test('redis: önekteki özel karakterler kaçırılır', async () => {
  const { st } = make();
  await st.setJSON('tabs/paid/2026-12-04/a', {});
  await st.setJSON('tabs/paid/2026-12-05/b', {});
  assert.deepEqual((await st.list({ prefix: 'tabs/paid/2026-12-04/' })).blobs.map((b) => b.key), ['tabs/paid/2026-12-04/a']);
  assert.deepEqual((await st.list({ prefix: 'a*' })).blobs, []);
});

test('redis: sunucu hatası anlaşılır hata fırlatır', async () => {
  const st = createRedisStore({ url: 'https://r.example', token: 'yanlis', fetch: async () => new Response(JSON.stringify({ error: 'WRONGPASS' }), { status: 401 }) });
  await assert.rejects(() => st.get('menu', { type: 'json' }), /Veri deposu hatası/);
});

test('redis: setIfAbsent yalnızca ilk yazışta başarılı (SET NX)', async () => {
  const { st, fake } = make();
  assert.equal(await st.setIfAbsent('orderclaim/x', 'approve'), true);
  assert.equal(await st.setIfAbsent('orderclaim/x', 'reject'), false);
  assert.equal(await st.get('orderclaim/x', { type: 'json' }), 'approve');
  assert.ok(fake.calls.some((c) => c[0] === 'SET' && c[3] === 'NX'));
});
