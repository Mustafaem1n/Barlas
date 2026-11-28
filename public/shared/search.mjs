// Türkçe büyük/küçük harf ve aksan duyarsız arama ("kunefe" ↔ "Künefe").
const MAP = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

export function fold(s) {
  return String(s || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => MAP[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Sorgudaki her kelime metinde geçiyorsa eşleşir; boş sorgu her şeyle eşleşir.
export function matches(query, text) {
  const words = fold(query).split(' ').filter(Boolean);
  const hay = fold(text);
  return words.every((w) => hay.includes(w));
}
