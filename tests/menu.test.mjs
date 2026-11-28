import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/menu.mjs';
import { setup } from './helpers/env.mjs';

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const menu = (...images) => ({
  cafe: { name: 'Barlas' },
  categories: [{ id: 'c', name: 'Tatlılar', items: images.map((image, i) => ({ id: `i${i}`, name: `Ürün ${i}`, price: 10, image })) }],
});
const put = (body, auth) => handler(new Request('http://x/api/menu', {
  method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));

test('kayıtta kaldırılan fotoğraf silinir, kalan korunur', async () => {
  const { fake, auth } = setup();
  await fake.set(`img/${A}`, new Uint8Array([1]));
  await fake.set(`img/${B}`, new Uint8Array([2]));
  await fake.setJSON('menu', menu(A, B));
  const res = await put(menu(B), auth);
  assert.equal(res.status, 200);
  assert.ok(!fake._keys().includes(`img/${A}`));
  assert.ok(fake._keys().includes(`img/${B}`));
});

test('ilk kayıt (önceki menü yok) hata vermez', async () => {
  const { auth } = setup();
  const res = await put(menu(A), auth);
  assert.equal(res.status, 200);
});
