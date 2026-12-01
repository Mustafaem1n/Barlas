# Adisyonda fiyat ayarı — kısa tasarım

**Neden:** Bazı siparişler menü fiyatından farklı satılıyor (ör. bol malzemeli waffle 270 değil 300). Kasada o masanın
o ürününün fiyatı elle artırılıp azaltılabilmeli.

## Kararlar (kullanıcı onayladı, 2026-12-01)
- Tüm ürünlerde, adisyondaki her satırda "−10 / +10" fiyat düğmeleri. Adım sabit 10 ₺.
- Ayar tek bir adede uygulanır: "2 × Waffle 270" satırında +10 → "1 × Waffle 270" + "1 × Waffle (+10) 280".
- Fark satır adında görünür: "Waffle (+30)" / "Waffle (−20)". Fiyat 0'ın altına inemez.
- Masaya sonradan eklenen ürün menü fiyatından eklenir (ayrı satır).

## Yaklaşımlar
1. **Satır anahtarı zaten `ürün@fiyat` (seçilen):** yeni işlem `price` bir adedi yeni fiyatlı satıra taşır; toplam,
   ödeme, taşıma, geri alma olduğu gibi çalışır. Yeni sunucu fonksiyonu yok (12/12).
2. Satıra "ekstra" kalemleri eklemek: daha karmaşık, kullanıcı istemedi.
3. Tüm satırın fiyatını değiştirmek: bir waffle bol, öteki normal olamaz.

## Builder'a kalan (benim kararlarım)
- Satır `base` (menü fiyatı) taşır; eski satırlarda yoksa `base = price` sayılır.
- Üst sınır 100.000 ₺; 0 ₺ (ikram) olabilir.
- Ödenenler ve kapatma özetinde de "(+30)" görünür.
