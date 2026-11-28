import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { sweepImages } from '../netlify/lib/images.mjs';
import imageHandler from '../netlify/functions/image.mjs';
import { setup } from './helpers/env.mjs';

const at = (iso) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); };
test.afterEach(() => mock.timers.reset());
const id = (c) => c.repeat(24);

test('sweepImages: hiçbir yerde kullanılmayan 24 saatten eski fotoğraf silinir; yeni ve kullanılanlar kalır', async () => {
  at('2026-12-02T12:00:00Z');
  const { fake } = setup();
  const old = '2026-12-01T10:00:00.000Z';
  const recent = '2026-12-02T11:00:00.000Z';
  for (const [c, uploadedAt] of [['a', old], ['b', old], ['c', old], ['d', old], ['e', recent]]) {
    await fake.set(`img/${id(c)}`, new Uint8Array([1]), { metadata: { type: 'image/jpeg', uploadedAt } });
  }
  await fake.set(`img/${id('f')}`, new Uint8Array([1]), { metadata: { type: 'image/jpeg' } }); // eski sürüm, tarih yok
  await fake.setJSON('menu', { categories: [{ items: [{ image: id('a') }] }] });
  await fake.setJSON('menu-yedek', { categories: [{ items: [{ image: id('b') }] }] });
  await fake.setJSON('campaigns', [{ image: id('c') }]);
  const removed = await sweepImages(fake);
  assert.deepEqual(removed.sort(), [id('d'), id('f')]);
  const keys = fake._keys();
  for (const c of ['a', 'b', 'c', 'e']) assert.ok(keys.includes(`img/${id(c)}`), c);
});

test('yüklenen fotoğrafa yüklenme zamanı yazılır', async () => {
  at('2026-12-02T12:00:00Z');
  const { fake, auth } = setup();
  const res = await imageHandler(new Request('http://x/api/image', { method: 'POST', headers: { ...auth, 'Content-Type': 'image/webp' }, body: new Uint8Array([1, 2]) }), { params: {} });
  const { id: newId } = await res.json();
  const meta = await fake.getMetadata(`img/${newId}`);
  assert.equal(meta.metadata.uploadedAt, '2026-12-02T12:00:00.000Z');
});

test('menü kaydı, kaydedilmeden bırakılmış eski fotoğrafları temizler', async () => {
  at('2026-12-03T12:00:00Z');
  const { fake, auth } = setup();
  await fake.set(`img/${id('9')}`, new Uint8Array([1]), { metadata: { type: 'image/jpeg', uploadedAt: '2026-12-01T00:00:00.000Z' } });
  const menu = (await import('../netlify/functions/menu.mjs')).default;
  const res = await menu(new Request('http://x/api/menu', {
    method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ cafe: {}, categories: [{ name: 'A', items: [{ name: 'Çay', price: 30 }] }] }),
  }));
  assert.equal(res.status, 200);
  assert.ok(!fake._keys().includes(`img/${id('9')}`));
});
