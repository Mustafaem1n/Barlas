// Europe/Istanbul saat yardımcıları. Türkiye 2016'dan beri yaz saati uygulamıyor: sabit UTC+03:00.
const OFFSET = '+03:00';
const OFFSET_MS = 3 * 60 * 60 * 1000;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isDate(v) {
  const m = DATE_RE.exec(typeof v === 'string' ? v : '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function isTime(v) {
  return TIME_RE.test(typeof v === 'string' ? v : '');
}

// 'YYYY-MM-DD' + 'HH:MM' (İstanbul) → Date; geçersizse null.
export function istanbulToDate(date, time) {
  if (!isDate(date) || !isTime(time)) return null;
  return new Date(`${date}T${time}:00${OFFSET}`);
}

// İstanbul'daki takvim günü.
export function istanbulToday(now = new Date()) {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Etkinliğin sitede kalacağı son an: bitiş saati varsa o an (başlangıçtan önceyse ertesi gün),
// yoksa ertesi sabah 05:00.
export function eventEndsAt({ date, time, endTime }) {
  if (isTime(endTime)) {
    const sameDay = endTime > time;
    return istanbulToDate(sameDay ? date : addDays(date, 1), endTime);
  }
  return istanbulToDate(addDays(date, 1), '05:00');
}

// İş günü sabah 05:00'te döner: gece 00:00–04:59 arası önceki güne sayılır.
export function businessDay(now = new Date()) {
  return istanbulToday(new Date(now.getTime() - 5 * 60 * 60 * 1000));
}
