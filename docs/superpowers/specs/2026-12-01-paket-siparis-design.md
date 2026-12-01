# Paket sipariş (kapıda nakit) — kısa tasarım

**Neden:** Kafe paket servis vermek istiyor. Ödeme alınmaz; kurye kapıda nakit alır. Müşteri ya siteden
sipariş verir (ad, telefon, adres) ya da o gün nöbetçi kişinin numarasını tek dokunuşla arar.

## Hedefler
- Ana sitede "🛵 Paket sipariş" düğmesi → `/paket` sayfası: menüden seçim, ad/telefon/adres/not, "ödeme kapıda nakit".
- Sayfanın başında "📞 Telefonla sipariş: <bugünün numarası>" (tel: bağlantısı).
- Sipariş panelde **Siparişler** sekmesine sesli uyarıyla düşer ("🛵 Paket — Ad"): adres, müşteri telefonu (tıkla-ara),
  ürünler, toplam. **Onayla / Reddet**, onaylananlarda **Teslim edildi — para alındı**.
- "Teslim edildi" → kayıt günün **Ödenenler** listesine "Paket — Ad" olarak eklenir (günlük ciroya girer). Geri alınamaz.
- Ayarlar → yeni aç/kapa "Paket sipariş" + **kişi listesi** (ad + numara, en çok 10) ve "Bugün aranacak" seçimi.
- Müşteri sipariş durumunu sayfada görür (onay bekliyor / onaylandı / onaylanmadı, lütfen arayın / teslim edildi).

## Değişmeyenler / anti-hedefler
- **Menü sitesi her zaman açık.** Özellik kapalıyken yalnızca paket düğmesi gizlenir, `/paket` "şu an paket servis yok" der.
- Ödeme altyapısı, teslimat bölgesi, en az tutar, teslimat ücreti yok.
- Yeni sunucu fonksiyonu yok (Vercel 12/12): `/api/table` (herkese açık) ve `/api/orders` (girişli) genişletilir.

## Yaklaşımlar
1. **Mevcut istek altyapısını genişletmek (seçilen):** `orders/<id>` kayıtları, rev, atomik claim, panel sekmesi aynen
   kullanılır; yeni tür `delivery`. Ucuz, tutarlı, sınırı aşmaz.
2. Ayrı paket uç noktası + ayrı panel sekmesi: fonksiyon sınırı yüzünden önce adisyon birleştirmesi gerekir; gereksiz.
3. Yalnızca telefon düğmesi: kullanıcı online sipariş de istedi.

## Kararlar (kullanıcı onayladı)
- Numara: kişi listesi + günün seçimi (A seçeneği).
- Paket adisyona girmez; teslimde Ödenenler'e "Paket" olarak eklenir.
- Kötüye kullanım: ad/telefon/adres zorunlu; aynı IP'den 10 dakikada en çok 3, toplamda 10 dakikada en çok 30 paket.

## Builder'a kalan (benim kararlarım)
- Müşteri bilgisi sınırları: ad 2–40, telefon 10–13 rakam, adres 3–300 (serbest tarif; kullanıcı isteği 2026-12-01), not 120 karakter.
- Müşterinin ad/telefon/adresi bir sonraki sipariş için yalnızca kendi telefonunda (localStorage) hatırlanır.
- Günün numarası seçili değilse menüdeki kafe telefonu gösterilir; o da yoksa telefon kutusu çıkmaz.
- Müşteri sayfası paket durumunu 90 dakikaya kadar seyrek sorar (ilk dk 5 sn → 15 sn → 60 sn).
