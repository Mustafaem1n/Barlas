import test from 'node:test';
import assert from 'node:assert/strict';
import { fold, matches } from '../public/shared/search.mjs';
import { createQueue } from '../public/shared/queue.mjs';

test('fold: Türkçe harf ve aksan duyarsız', () => {
  assert.equal(fold('  Künefe  ŞIRA İçli Çay Ğ Ö '), 'kunefe sira icli cay g o');
  assert.equal(fold('ISPANAKLI'), 'ispanakli');
});

test('matches: her kelime geçmeli', () => {
  assert.ok(matches('kunefe', 'Künefe'));
  assert.ok(matches('turk kah', 'Türk Kahvesi'));
  assert.ok(matches('', 'Çay'));
  assert.ok(!matches('cay latte', 'Çay'));
});

const tick = () => new Promise((r) => setTimeout(r, 0));

test('kuyruk: sırayla gönderir, her yanıtta durum bildirir', async () => {
  const sent = [];
  const states = [];
  let release;
  const q = createQueue({
    send: (op) => { sent.push(op.n); return new Promise((r) => { release = () => r({ n: op.n }); }); },
    onState: (s) => states.push(s.n),
  });
  q.push({ n: 1 }); q.push({ n: 2 }); q.push({ n: 3 });
  await tick();
  assert.deepEqual(sent, [1]);
  assert.equal(q.pending(), 3);
  release(); await tick(); await tick();
  assert.deepEqual(sent, [1, 2]);
  release(); await tick(); await tick();
  release(); await tick(); await tick();
  assert.deepEqual(states, [1, 2, 3]);
  assert.equal(q.pending(), 0);
});

test('kuyruk: hata → durur, mesaj; retry ile aynı işlemden devam', async () => {
  let fail = true;
  const errors = [];
  const sent = [];
  const q = createQueue({
    send: async (op) => { sent.push(op.n); if (fail) throw new Error('Sunucuya ulaşılamadı'); return op; },
    onState: () => {},
    onError: (m) => errors.push(m),
  });
  q.push({ n: 1 }); q.push({ n: 2 });
  await tick(); await tick();
  assert.deepEqual(sent, [1]);
  assert.equal(errors.at(-1), 'Sunucuya ulaşılamadı');
  assert.equal(q.pending(), 2);
  fail = false;
  q.retry(); await tick(); await tick(); await tick(); await tick();
  assert.deepEqual(sent, [1, 1, 2]);
  assert.equal(errors.at(-1), null);
  assert.equal(q.pending(), 0);
});

test('kuyruk: oturum düşünce bekler, resume ile devam', async () => {
  let authed = false;
  let paused = 0;
  const done = [];
  const q = createQueue({
    send: async (op) => { if (!authed) throw new Error('unauthorized'); return op; },
    onState: (s) => done.push(s.n),
    onPause: () => { paused++; },
  });
  q.push({ n: 1 });
  await tick(); await tick();
  assert.equal(paused, 1);
  assert.equal(q.pending(), 1);
  authed = true;
  q.resume(); await tick(); await tick(); await tick();
  assert.deepEqual(done, [1]);
});
