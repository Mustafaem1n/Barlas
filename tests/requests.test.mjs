import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../netlify/functions/requests.mjs';
import { normalizePhone, formatPhone, ORG_TYPES } from '../netlify/lib/requests.mjs';
import { setup } from './helpers/env.mjs';

const at = (iso) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); };
test.afterEach(() => mock.timers.reset());

const valid = (over = {}) => ({
  type: 'Düğün', typeOther: '', date: '2026-12-20', duration: '4 saat',
  name: 'Ayşe', phone: '0532 123 45 67', note: '', consent: true, hp_t7q: '', ...over,
});
let ipSeq = 0;
const post = (body, ip = `10.0.0.${++ipSeq}`) => handler(new Request('http://x/api/requests', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}), { ip });
const call = (method, auth, { query = '', body } = {}) => handler(new Request(`http://x/api/requests${query}`, {
  method, headers: { ...auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}), { ip: '1.1.1.1' });

test('normalizePhone: kabul edilen biçimler', () => {
  assert.equal(normalizePhone('0532 123 45 67'), '+905321234567');
  assert.equal(normalizePhone('+90 532 123 45 67'), '+905321234567');
  assert.equal(normalizePhone('5321234567'), '+905321234567');
  assert.equal(normalizePhone('0 (212) 555 12 34'), '+902125551234');
});

test('normalizePhone: reddedilenler', () => {
  for (const v of ['123', 'abc', '1234567890', '', undefined, '0532 123 45 678 9']) assert.equal(normalizePhone(v), null);
});

test('formatPhone', () => {
  assert.equal(formatPhone('+905321234567'), '0532 123 45 67');
});

test('POST geçerli → 201, kayıt status new', async () => {
  at('2026-12-01T09:00:00Z');
  const { fake } = setup();
  const res = await post(valid());
  assert.equal(res.status, 201);
  const keys = fake._keys().filter((k) => k.startsWith('requests/'));
  assert.equal(keys.length, 1);
  const saved = await fake.get(keys[0], { type: 'json' });
  assert.equal(saved.status, 'new');
  assert.equal(saved.phone, '+905321234567');
  assert.equal(saved.type, 'Düğün');
  assert.match(saved.id, /^\d{14}-[a-f0-9]{6}$/);
});

test('POST "Diğer" + boş typeOther → 400', async () => {
  at('2026-12-01T09:00:00Z');
  setup();
  const res = await post(valid({ type: 'Diğer', typeOther: ' ' }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /organizasyon türünü yazın/);
});

test('POST consent yok → 400 mesaj', async () => {
  at('2026-12-01T09:00:00Z');
  setup();
  const res = await post(valid({ consent: false }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /bilgilendirme metnini onaylayın/);
});

test('POST geçersiz telefon / tür / süre → 400', async () => {
  at('2026-12-01T09:00:00Z');
  setup();
  assert.match((await (await post(valid({ phone: '123' }))).json()).error, /Geçerli bir telefon/);
  assert.match((await (await post(valid({ type: 'Parti' }))).json()).error, /türünü seçin/);
  assert.match((await (await post(valid({ duration: '' }))).json()).error, /süre/i);
});

test('POST dünkü tarih → 400 (İstanbul günü)', async () => {
  at('2026-12-01T21:30:00Z'); // İstanbul 2 Aralık 00:30
  setup();
  const res = await post(valid({ date: '2026-12-01' }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Geçmiş bir tarih/);
  assert.equal((await post(valid({ date: '2026-12-02' }))).status, 201);
});

test('POST eski "website" alanı dolu olsa da (tarayıcı otomatik doldurması) talep kaydedilir', async () => {
  at('2026-12-01T09:00:00Z');
  const { fake } = setup();
  const res = await post(valid({ website: 'https://ornek.com' }));
  assert.equal(res.status, 201);
  assert.equal(fake._keys().filter((k) => k.startsWith('requests/')).length, 1);
});

test('POST honeypot dolu → 200 ama kayıt yok', async () => {
  at('2026-12-01T09:00:00Z');
  const { fake } = setup();
  const res = await post(valid({ hp_t7q: 'spam' }));
  assert.equal(res.status, 200);
  assert.equal(fake._keys().filter((k) => k.startsWith('requests/')).length, 0);
});

test('POST aynı ip 6. kez → 429', async () => {
  at('2026-12-01T09:00:00Z');
  setup();
  for (let i = 0; i < 5; i++) assert.equal((await post(valid(), '9.9.9.9')).status, 201);
  const res = await post(valid(), '9.9.9.9');
  assert.equal(res.status, 429);
  assert.match((await res.json()).error, /Çok fazla deneme/);
  at('2026-12-01T09:11:00Z'); // 10 dk sonra yeniden izin
  assert.equal((await post(valid(), '9.9.9.9')).status, 201);
});

test('GET oturumsuz → 401; auth → yeniden eskiye, newCount', async () => {
  at('2026-12-01T09:00:00Z');
  const { auth } = setup();
  await post(valid({ name: 'İlk' }));
  at('2026-12-01T09:05:00Z');
  await post(valid({ name: 'İkinci' }));
  assert.equal((await call('GET', {})).status, 401);
  const data = await (await call('GET', auth)).json();
  assert.deepEqual(data.items.map((r) => r.name), ['İkinci', 'İlk']);
  assert.equal(data.newCount, 2);
});

test('PATCH called → newCount düşer; DELETE → silinir; geçersiz id → 404', async () => {
  at('2026-12-01T09:00:00Z');
  const { auth, fake } = setup();
  await post(valid());
  const [item] = (await (await call('GET', auth)).json()).items;
  const patched = await call('PATCH', auth, { body: { id: item.id, status: 'called' } });
  assert.equal(patched.status, 200);
  assert.equal((await (await call('GET', auth)).json()).newCount, 0);
  assert.equal((await call('PATCH', auth, { body: { id: '../menu', status: 'called' } })).status, 404);
  assert.equal((await call('PATCH', auth, { body: { id: item.id, status: 'x' } })).status, 400);
  assert.equal((await call('PATCH', {}, { body: { id: item.id, status: 'new' } })).status, 401);
  assert.equal((await call('DELETE', auth, { query: `?id=${item.id}` })).status, 200);
  assert.equal(fake._keys().filter((k) => k.startsWith('requests/')).length, 0);
  assert.equal((await call('DELETE', auth, { query: `?id=${item.id}` })).status, 404);
});

test('istemci tür listesi sunucuyla aynı', () => {
  let src = '';
  try { src = readFileSync(new URL('../public/site/request-form.js', import.meta.url), 'utf8'); } catch { /* henüz yok */ }
  for (const t of ORG_TYPES) assert.ok(src.includes(`'${t}'`), `istemcide eksik: ${t}`);
});

test('"Şirket etkinliği" artık seçenek değil', async () => {
  assert.ok(!ORG_TYPES.includes('Şirket etkinliği'));
  at('2026-12-01T09:00:00Z');
  setup();
  const res = await post(valid({ type: 'Şirket etkinliği' }));
  assert.equal(res.status, 400);
  const src = readFileSync(new URL('../public/site/request-form.js', import.meta.url), 'utf8');
  assert.ok(!src.includes("'Şirket etkinliği'"));
  assert.ok(!src.includes('rf-fab'), 'alttaki sabit düğme kaldırılmalı');
});
