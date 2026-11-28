import test from 'node:test';
import assert from 'node:assert/strict';
import { istanbulToDate, istanbulToday, addDays, eventEndsAt } from '../netlify/lib/time.mjs';

test('istanbulToDate: İstanbul saati UTC+3 olarak çevrilir', () => {
  assert.equal(istanbulToDate('2026-11-30', '23:59').toISOString(), '2026-11-30T20:59:00.000Z');
});

test('istanbulToDate: geçersiz tarih/saat → null', () => {
  assert.equal(istanbulToDate('2026-13-01', '10:00'), null);
  assert.equal(istanbulToDate('2026-11-30', '25:00'), null);
  assert.equal(istanbulToDate('2026-02-30', '10:00'), null);
  assert.equal(istanbulToDate('', '10:00'), null);
});

test('istanbulToday: UTC 21:30 İstanbul\'da ertesi gün', () => {
  assert.equal(istanbulToday(new Date('2026-11-30T21:30:00Z')), '2026-12-01');
  assert.equal(istanbulToday(new Date('2026-11-30T20:30:00Z')), '2026-11-30');
});

test('addDays ay/yıl sınırını geçer', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('eventEndsAt: bitiş saati yoksa ertesi sabah 05:00', () => {
  assert.equal(eventEndsAt({ date: '2026-12-04', time: '21:00', endTime: '' }).toISOString(), '2026-12-05T02:00:00.000Z');
});

test('eventEndsAt: bitiş saati aynı gün', () => {
  assert.equal(eventEndsAt({ date: '2026-12-04', time: '21:00', endTime: '23:30' }).toISOString(), '2026-12-04T20:30:00.000Z');
});

test('eventEndsAt: bitiş başlangıçtan önceyse ertesi gün', () => {
  assert.equal(eventEndsAt({ date: '2026-12-04', time: '22:00', endTime: '02:00' }).toISOString(), '2026-12-04T23:00:00.000Z');
});

test('businessDay: İstanbul 00:30 önceki gün, 05:00 aynı gün', async () => {
  const { businessDay } = await import('../netlify/lib/time.mjs');
  assert.equal(businessDay(new Date('2026-12-04T21:30:00Z')), '2026-12-04'); // 5 Ara 00:30
  assert.equal(businessDay(new Date('2026-12-05T01:59:00Z')), '2026-12-04'); // 5 Ara 04:59
  assert.equal(businessDay(new Date('2026-12-05T02:00:00Z')), '2026-12-05'); // 5 Ara 05:00
});
