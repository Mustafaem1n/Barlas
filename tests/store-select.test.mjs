import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../netlify/lib/store.mjs';

test('Vercel\'de Redis bağlı değilse ne yapılacağını söyleyen hata', () => {
  process.env.VERCEL = '1';
  delete process.env.KV_REST_API_URL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  assert.throws(() => store(), /Upstash Redis/);
  delete process.env.VERCEL;
});

test('Vercel köprüsü beklenmeyen hatayı JSON mesajı olarak döner (panel gösterebilsin)', async () => {
  process.env.VERCEL = '1';
  process.env.ADMIN_USER = 'u';
  process.env.ADMIN_PASSWORD = 'p';
  const { GET } = await import('../api/menu.js');
  const res = await GET(new Request('https://x.vercel.app/api/menu'));
  assert.equal(res.status, 500);
  assert.match((await res.json()).error, /Upstash Redis/);
  delete process.env.VERCEL;
});
