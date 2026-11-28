import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePlan, autoLayout, reconcile, ITEM_KINDS, isEmptyPlan } from '../public/shared/floorplan.mjs';

test('normalizePlan kırpar ve sınırlar', () => {
  const items = Array.from({ length: 500 }, (_, i) => ({ kind: 'door', x: 0.5, y: 0.5, id: `d${i}` }));
  const p = normalizePlan({
    tables: {
      's-1': { x: 1.4, y: -2, shape: 'round' },
      's-2': { x: 0.5, y: 0.5, shape: 'üçgen' },
      's-abc': { x: 0.5, y: 0.5 },
      'b-1': { x: 0.5, y: 0.5 },
      's-3': { x: 'a', y: 0.5 },
    },
    items: [
      { kind: 'stage', x: 0.5, y: 0.2, w: 0.01, h: 2 },
      { kind: 'uzay', x: 0.5, y: 0.5 },
      { kind: 'custom', label: '  ', x: 0.5, y: 0.5 },
      { kind: 'custom', label: 'Mutfak kapısı uzun bir etiket metni', x: 0.5, y: 0.5 },
      ...items,
    ],
  });
  assert.deepEqual(p.tables['s-1'], { x: 0.97, y: 0.03, shape: 'round', rot: 0 });
  assert.equal(p.tables['s-2'].shape, 'square');
  assert.equal(p.tables['s-abc'], undefined);
  assert.equal(p.tables['b-1'], undefined);
  assert.equal(p.tables['s-3'], undefined);
  assert.equal(p.items.length, 40);
  assert.deepEqual([p.items[0].kind, p.items[0].label, p.items[0].w, p.items[0].h], ['stage', 'Sahne', 0.04, 0.8]);
  assert.equal(p.items[1].kind, 'custom');
  assert.equal(p.items[1].label.length, 20);
  assert.equal(p.items[2].label, ITEM_KINDS.door);
  assert.match(p.items[0].id, /^[\w-]{1,40}$/);
  assert.deepEqual(normalizePlan(null), { tables: {}, items: [] });
});

test('autoLayout 12 masa → 12 benzersiz konum, hepsi 0–1', () => {
  const t = autoLayout(12);
  const keys = Object.keys(t);
  assert.equal(keys.length, 12);
  assert.ok(keys.every((k) => /^s-\d+$/.test(k)));
  const spots = new Set(keys.map((k) => `${t[k].x},${t[k].y}`));
  assert.equal(spots.size, 12);
  assert.ok(keys.every((k) => t[k].x > 0 && t[k].x < 1 && t[k].y > 0 && t[k].y < 1));
  assert.deepEqual(autoLayout(0), {});
});

test('reconcile 20→22: yeni masalar yerleşmemiş', () => {
  const plan = { tables: autoLayout(20), items: [] };
  const r = reconcile(plan, 22);
  assert.deepEqual(r.unplaced, ['s-21', 's-22']);
  assert.equal(r.placed.length, 20);
});

test('reconcile 22→20: fazla masalar plandan düşer', () => {
  const plan = { tables: autoLayout(22), items: [] };
  const r = reconcile(plan, 20);
  assert.equal(r.plan.tables['s-21'], undefined);
  assert.equal(r.plan.tables['s-22'], undefined);
  assert.deepEqual(r.unplaced, []);
  assert.equal(Object.keys(plan.tables).length, 22); // girdi değişmez
  assert.ok(isEmptyPlan({ tables: {}, items: [] }));
  assert.ok(!isEmptyPlan(plan));
});

test('overlaps: telefonda üst üste binecek masaları bulur', async () => {
  const { overlaps } = await import('../public/shared/floorplan.mjs');
  const tables = { 's-1': { x: 0.5, y: 0.5 }, 's-2': { x: 0.58, y: 0.55 }, 's-3': { x: 0.9, y: 0.9 } };
  assert.deepEqual([...overlaps({ tables })].sort(), ['s-1', 's-2']);
  assert.equal(overlaps({ tables: { 's-1': { x: 0.2, y: 0.2 }, 's-2': { x: 0.2, y: 0.4 } } }).size, 0);
});

test('autoLayout 35 masaya kadar telefonda üst üste bindirmez', async () => {
  const { overlaps } = await import('../public/shared/floorplan.mjs');
  for (const n of [1, 12, 20, 28, 35]) assert.equal(overlaps({ tables: autoLayout(n) }).size, 0, `n=${n}`);
});

test('normalizePlan döndürme açısını saklar ve 0–359 aralığına getirir', () => {
  const p = normalizePlan({
    tables: { 's-1': { x: 0.5, y: 0.5, rot: 45 }, 's-2': { x: 0.2, y: 0.2, rot: -15 }, 's-3': { x: 0.8, y: 0.8 } },
    items: [
      { kind: 'stage', x: 0.5, y: 0.2, rot: 375 },
      { kind: 'bar', x: 0.5, y: 0.8, rot: 'yamuk' },
      { kind: 'door', x: 0.1, y: 0.9, rot: 90.4 },
    ],
  });
  assert.equal(p.tables['s-1'].rot, 45);
  assert.equal(p.tables['s-2'].rot, 345);
  assert.equal(p.tables['s-3'].rot, 0);
  assert.deepEqual(p.items.map((i) => i.rot), [15, 0, 90]);
});
