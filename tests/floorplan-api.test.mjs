import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/floorplan.mjs';
import { setup } from './helpers/env.mjs';

const call = (auth, method, body, raw) => handler(new Request('http://x/api/floorplan', {
  method,
  headers: { ...auth, ...(body || raw ? { 'Content-Type': 'application/json' } : {}) },
  body: raw ?? (body ? JSON.stringify(body) : undefined),
}));

test('oturumsuz → 401', async () => {
  setup();
  assert.equal((await call({}, 'GET')).status, 401);
  assert.equal((await call({}, 'PUT', { tables: {}, items: [] })).status, 401);
});

test('kayıt yokken otomatik yerleşim, saved false', async () => {
  const { auth, fake } = setup();
  await fake.setJSON('tabs/settings', { salon: 8, garden: 2 });
  const data = await (await call(auth, 'GET')).json();
  assert.equal(data.saved, false);
  assert.deepEqual(Object.keys(data.plan.tables).sort(), ['s-1', 's-2', 's-3', 's-4', 's-5', 's-6', 's-7', 's-8']);
  assert.deepEqual(data.plan.items, []);
});

test('PUT kırpar ve kaydeder, GET aynısını döner', async () => {
  const { auth } = setup();
  const res = await call(auth, 'PUT', {
    tables: { 's-1': { x: 0.2, y: 1.5, shape: 'round' } },
    items: [{ kind: 'stage', x: 0.5, y: 0.1 }],
  });
  assert.equal(res.status, 200);
  const saved = await (await call(auth, 'GET')).json();
  assert.equal(saved.saved, true);
  assert.deepEqual(saved.plan.tables['s-1'], { x: 0.2, y: 0.97, shape: 'round', rot: 0 });
  assert.equal(saved.plan.items[0].label, 'Sahne');
});

test('PUT salon sayısı dışındaki masa atılır', async () => {
  const { auth } = setup(); // varsayılan 20 salon masası
  const data = await (await call(auth, 'PUT', { tables: { 's-30': { x: 0.5, y: 0.5 }, 's-2': { x: 0.5, y: 0.5 } }, items: [] })).json();
  assert.deepEqual(Object.keys(data.plan.tables), ['s-2']);
});

test('büyük gövde → 413, bozuk JSON → 400', async () => {
  const { auth } = setup();
  assert.equal((await call(auth, 'PUT', null, 'x'.repeat(60_000))).status, 413);
  assert.equal((await call(auth, 'PUT', null, '{bozuk')).status, 400);
});

test('masa sayısı azalınca GET kayıtlı plandaki fazla masaları döndürmez', async () => {
  const { auth, fake } = setup();
  await fake.setJSON('tabs/settings', { salon: 22, garden: 0 });
  const tables = Object.fromEntries(Array.from({ length: 22 }, (_, i) => [`s-${i + 1}`, { x: 0.5, y: 0.5 }]));
  await call(auth, 'PUT', { tables, items: [] });
  await fake.setJSON('tabs/settings', { salon: 20, garden: 0 });
  const data = await (await call(auth, 'GET')).json();
  assert.equal(data.plan.tables['s-21'], undefined);
  assert.equal(data.plan.tables['s-22'], undefined);
  assert.ok(data.plan.tables['s-20']);
});
