import { isDate, istanbulToday } from './time.mjs';

export const ORG_TYPES = ['Düğün', 'Nişan', 'Söz', 'Kına', 'Asker eğlencesi', 'Doğum günü', 'Şirket etkinliği', 'Diğer'];

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Türkiye telefonu → '+90XXXXXXXXXX' (cep 5xx, sabit 2xx/3xx/4xx, 850 vb. 8xx); geçersizse null.
export function normalizePhone(input) {
  let d = String(input ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('90')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length !== 10 || !/^[23458]/.test(d)) return null;
  return `+90${d}`;
}

// '+905321234567' → '0532 123 45 67'
export function formatPhone(p) {
  const d = String(p || '').replace(/^\+90/, '');
  if (!/^\d{10}$/.test(d)) return String(p || '');
  return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;
}

// Sitedeki teklif formundan gelen talebi doğrular; hata varsa Türkçe mesajla fırlatır.
export function validateRequest(input, now = new Date()) {
  const r = input && typeof input === 'object' ? input : {};
  const type = str(r.type, 40);
  if (!ORG_TYPES.includes(type)) throw new Error('Lütfen organizasyon türünü seçin');
  const typeOther = type === 'Diğer' ? str(r.typeOther, 80) : '';
  if (type === 'Diğer' && !typeOther) throw new Error('Lütfen organizasyon türünü yazın');
  if (!isDate(r.date)) throw new Error('Lütfen organizasyon tarihini seçin');
  if (r.date < istanbulToday(now)) throw new Error('Geçmiş bir tarih seçilemez');
  const duration = str(r.duration, 60);
  if (!duration) throw new Error('Lütfen organizasyonun süresini yazın');
  const phone = normalizePhone(r.phone);
  if (!phone) throw new Error('Geçerli bir telefon numarası girin');
  if (r.consent !== true) throw new Error('Devam etmek için bilgilendirme metnini onaylayın');
  return {
    type,
    typeOther,
    date: r.date,
    duration,
    name: str(r.name, 80),
    phone,
    note: str(r.note, 500),
  };
}
