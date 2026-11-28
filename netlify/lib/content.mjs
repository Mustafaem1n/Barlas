import crypto from 'node:crypto';
import { isImageId } from './images.mjs';
import { istanbulToDate, isTime, eventEndsAt } from './time.mjs';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function uniqueIds(prefix) {
  const seen = new Set();
  return (id) => {
    let out = /^[\w-]{1,40}$/.test(id || '') ? id : `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
    while (seen.has(out)) out = `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
    seen.add(out);
    return out;
  };
}

function itemsOf(input, max, label) {
  const items = input && Array.isArray(input.items) ? input.items : null;
  if (!items) throw new Error(`${label} verisi liste olmalı`);
  if (items.length > max) throw new Error(`En fazla ${max} ${label.toLocaleLowerCase('tr-TR')} eklenebilir`);
  return items;
}

// Panelden gelen kampanya listesi → temiz liste (endsAt hesaplanır). Hata varsa açıklayıcı mesajla fırlatır.
export function validateCampaigns(input) {
  const id = uniqueIds('kmp');
  return itemsOf(input, 30, 'Kampanya').map((raw, i) => {
    const c = raw || {};
    const title = str(c.title, 80);
    if (!title) throw new Error(`${i + 1}. kampanyanın başlığı boş`);
    const endTime = isTime(c.endTime) ? c.endTime : '23:59';
    const end = istanbulToDate(c.endDate, endTime);
    if (!end) throw new Error(`"${title}" için bitiş tarihi geçersiz`);
    return {
      id: id(c.id),
      title,
      description: str(c.description, 240),
      image: isImageId(c.image) ? c.image : '',
      endDate: c.endDate,
      endTime,
      endsAt: end.toISOString(),
    };
  });
}

// Panelden gelen etkinlik listesi → başlangıca göre sıralı temiz liste.
export function validateEvents(input) {
  const id = uniqueIds('etk');
  const events = itemsOf(input, 60, 'Etkinlik').map((raw, i) => {
    const e = raw || {};
    const title = str(e.title, 100);
    if (!title) throw new Error(`${i + 1}. etkinliğin başlığı boş`);
    const start = istanbulToDate(e.date, e.time);
    if (!start) {
      throw new Error(istanbulToDate(e.date, '00:00')
        ? `"${title}" için başlangıç saati geçersiz`
        : `"${title}" için tarih geçersiz`);
    }
    const endTime = e.endTime == null ? '' : String(e.endTime).trim();
    if (endTime && !isTime(endTime)) throw new Error(`"${title}" için bitiş saati geçersiz`);
    return {
      id: id(e.id),
      title,
      description: str(e.description, 300),
      image: isImageId(e.image) ? e.image : '',
      date: e.date,
      time: e.time,
      endTime,
      startsAt: start.toISOString(),
      endsAt: eventEndsAt({ date: e.date, time: e.time, endTime }).toISOString(),
    };
  });
  return events.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
