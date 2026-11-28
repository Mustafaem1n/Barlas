import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCampaigns, validateEvents } from '../netlify/lib/content.mjs';

test('kampanya: endsAt hesaplanır, endTime varsayılanı 23:59', () => {
  const [c] = validateCampaigns({ items: [{ title: ' Çay + Simit ', endDate: '2026-11-30' }] });
  assert.equal(c.title, 'Çay + Simit');
  assert.equal(c.endTime, '23:59');
  assert.equal(c.endsAt, '2026-11-30T20:59:00.000Z');
  assert.match(c.id, /^[\w-]{1,40}$/);
});

test('kampanya: başlık boş / tarih yok → hata mesajı', () => {
  assert.throws(() => validateCampaigns({ items: [{ title: 'A', endDate: '2026-11-30' }, { title: '', endDate: '2026-11-30' }] }), /2\. kampanyanın başlığı boş/);
  assert.throws(() => validateCampaigns({ items: [{ title: 'İndirim' }] }), /"İndirim" için bitiş tarihi geçersiz/);
  assert.throws(() => validateCampaigns({}), /liste/);
});

test('kampanya: geçersiz image → boş', () => {
  const [c] = validateCampaigns({ items: [{ title: 'A', endDate: '2026-11-30', image: '../x' }] });
  assert.equal(c.image, '');
});

test('etkinlik: startsAt\'e göre sıralanır, endsAt eventEndsAt ile aynı', () => {
  const items = validateEvents({ items: [
    { title: 'Cumartesi', date: '2026-12-05', time: '21:00' },
    { title: 'Cuma', date: '2026-12-04', time: '22:00', endTime: '02:00' },
  ] });
  assert.deepEqual(items.map((e) => e.title), ['Cuma', 'Cumartesi']);
  assert.equal(items[0].startsAt, '2026-12-04T19:00:00.000Z');
  assert.equal(items[0].endsAt, '2026-12-04T23:00:00.000Z');
  assert.equal(items[1].endTime, '');
  assert.equal(items[1].endsAt, '2026-12-06T02:00:00.000Z');
});

test('etkinlik: saat yok → hata', () => {
  assert.throws(() => validateEvents({ items: [{ title: 'Türkü gecesi', date: '2026-12-04' }] }), /"Türkü gecesi" için başlangıç saati geçersiz/);
  assert.throws(() => validateEvents({ items: [{ title: 'X', date: '2026-12-04', time: '21:00', endTime: '9' }] }), /bitiş saati geçersiz/);
});
