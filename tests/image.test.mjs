import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/image.mjs';
import { setup } from './helpers/env.mjs';

const bytes = (n, fill = 7) => new Uint8Array(n).fill(fill);

function upload(body, headers) {
  return handler(new Request('http://x/api/image', { method: 'POST', body, headers }), { params: {} });
}
function fetchImg(id) {
  return handler(new Request(`http://x/img/${id}`), { params: { id } });
}

test('yükleme oturumsuz → 401', async () => {
  setup();
  const res = await upload(bytes(10), { 'Content-Type': 'image/jpeg' });
  assert.equal(res.status, 401);
});

test('geçerli jpeg yükleme → 201, id 24 hex, store\'da img/<id> var', async () => {
  const { fake, auth } = setup();
  const res = await upload(bytes(100), { ...auth, 'Content-Type': 'image/jpeg' });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.match(body.id, /^[a-f0-9]{24}$/);
  assert.equal(body.url, `/img/${body.id}`);
  assert.ok(fake._keys().includes(`img/${body.id}`));
});

test('image/gif → 415', async () => {
  const { auth } = setup();
  const res = await upload(bytes(10), { ...auth, 'Content-Type': 'image/gif' });
  assert.equal(res.status, 415);
});

test('1_500_001 bayt → 413', async () => {
  const { auth } = setup();
  const res = await upload(bytes(1_500_001), { ...auth, 'Content-Type': 'image/webp' });
  assert.equal(res.status, 413);
  assert.match((await res.json()).error, /çok büyük/);
});

test('boş gövde → 400', async () => {
  const { auth } = setup();
  const res = await upload(new Uint8Array(0), { ...auth, 'Content-Type': 'image/png' });
  assert.equal(res.status, 400);
});

test('GET /img/<yüklenen id> → 200, aynı baytlar, doğru başlıklar', async () => {
  const { auth } = setup();
  const sent = bytes(50, 42);
  const { id } = await (await upload(sent, { ...auth, 'Content-Type': 'image/jpeg' })).json();
  const res = await fetchImg(id);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.match(res.headers.get('cache-control'), /immutable/);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), sent);
});

test('GET geçersiz veya olmayan id → 404', async () => {
  setup();
  assert.equal((await fetchImg('../menu')).status, 404);
  assert.equal((await fetchImg('menu')).status, 404);
  assert.equal((await fetchImg('b'.repeat(24))).status, 404);
});
