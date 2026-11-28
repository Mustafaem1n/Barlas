// Panelde tarih yardımcıları (İstanbul).
export const istanbulToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const fmt = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});
// ISO → '30 Kasım 23:59'
export const fmtDateTime = (iso) => fmt.format(new Date(iso));

const dayFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long', weekday: 'long' });
// 'YYYY-MM-DD' → '4 Aralık Cuma'
export const fmtDay = (date) => dayFmt.format(new Date(`${date}T00:00:00Z`));
