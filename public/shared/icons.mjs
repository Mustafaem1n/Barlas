// Kategori simgeleri — panelde seçilebilenler ve ada göre otomatik seçim kuralı.
// Sunucu yalnızca bu listedeki simgeleri kabul eder. (public/app.js aynı otomatik kuralı kullanır.)

export const ICON_CHOICES = [
  '☕', '🫖', '🧊', '🥤', '🍹', '🍸', '🍷', '🍺', '🧃', '🥛',
  '🍰', '🧁', '🍫', '🍦', '🍩', '🍪', '🍳', '🥐', '🥪', '🌯',
  '🍔', '🍕', '🍝', '🍽️', '🍗', '🥩', '🍟', '🥗', '🍲', '🥘',
  '🌮', '🍿', '🥜', '🍉', '🍓', '💨', '🎵', '⭐',
];

const FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (c) => FOLD[c]);

export const AUTO_RULES = [
  [/sicak|kahve|cay/, '☕'],
  [/soguk|buzlu|serinlet|limonata|frozen/, '🧊'],
  [/tatli|pasta|dondurma|kek/, '🍰'],
  [/kahvalti/, '🍳'],
  [/atistirma|tost|sandvic|aperatif/, '🥪'],
  [/yemek|ana|izgara|burger|pizza|makarna/, '🍽️'],
  [/salata/, '🥗'],
  [/mesrubat|icecek|meyve|su/, '🥤'],
  [/nargile/, '💨'],
];

export function autoIcon(name) {
  const f = fold(name);
  return (AUTO_RULES.find(([re]) => re.test(f)) || [null, '🍽️'])[1];
}
