// Müşteri sayfası modülleri için küçük ortak yardımcılar.

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function parts(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, wd };
}

// '2026-12-04' → '4 Aralık Cuma'
export function fmtDay(date) {
  const { m, d, wd } = parts(date);
  return `${d} ${MONTHS[m - 1]} ${DAYS[wd]}`;
}

// '2026-12-04' → { day: '4', month: 'Ara', weekday: 'Cuma' }
export function dayBadge(date) {
  const { m, d, wd } = parts(date);
  return { day: String(d), month: MONTHS[m - 1].slice(0, 3), weekday: DAYS[wd] };
}

// '2026-12-04' → '4 Aralık'
export function fmtDate(date) {
  const { m, d } = parts(date);
  return `${d} ${MONTHS[m - 1]}`;
}

// Görsel: yüklenince belirir, yüklenemezse hiç iz bırakmadan kaldırılır.
export function photo(id, cls, alt, onMissing) {
  const img = el('img', cls);
  img.src = `/img/${encodeURIComponent(id)}`;
  img.alt = alt || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('load', () => img.classList.add('loaded'));
  img.addEventListener('error', () => {
    img.remove();
    if (onMissing) onMissing();
  });
  return img;
}
