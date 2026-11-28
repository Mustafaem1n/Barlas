# Barlas — Site Revizyonu Tasarım Belgesi

Tarih: 2026-11-28
Durum: Onay bekliyor (builder check yapıldı, sahip soruları cevaplandı)

## 1. Amaç ve neden

Barlas, canlı müzikli (saz/davul — logodan) bir kafe/mekân. Mevcut proje, QR ile açılan bir dijital menü ve
`/admin` altında şifreli bir menü düzenleme paneli. Sahibi bunu **mekânın tüm günlük dijital işini
gören tek bir site** hâline getirmek istiyor:

- Müşteri tarafı: profesyonel görünen, kategorili, fotoğraflı menü + kampanyalar + etkinlik takvimi
  + organizasyon teklif formu. Logo ve logonun renk paleti kullanılacak.
- Kasa tarafı: aynı `/admin` panelinden menü/kampanya/etkinlik yönetimi, organizasyon taleplerini
  görüp arama, ve **masa adisyonu** (masaya ürün girme, anlık tutar, masayı kapatıp ödendi işaretleme).

Sahibi teknik değil; teknik kararlar uygulayıcıya bırakıldı. Arayüz dili Türkçe.

## 2. Hedefler

1. **Adres ve giriş:** Site normal bir URL'de yayında (şimdilik `*.netlify.app`). `/admin` → kullanıcı adı +
   şifre ekranı → doğruysa panel. Müşteri sayfasında panele giden **hiçbir** link/buton/ipucu yok
   (mevcut davranış korunur).
2. **Menü (müşteri):** Kategorilere ayrılmış (Tatlılar, Yemekler, İçecekler vb.), profesyonel görünüm.
   Ürünün fotoğrafı varsa gösterilir; **yoksa fotoğraf alanı hiç render edilmez** (boş kutu, placeholder,
   ikon yok — satır, fotoğraf kavramı hiç yokmuş gibi düzgün durur). Arama ve kategori çipleri korunur.
3. **Kampanyalar:** Ana sayfa girişinde yatay kaydırılabilir kart şeridi. Panelden eklenir: başlık,
   kısa açıklama, isteğe bağlı görsel, **bitiş tarih-saati**. Bitiş geçince sitede otomatik görünmez.
   Aktif kampanya yoksa şerit hiç görünmez.
4. **Etkinlik takvimi (canlı müzik vb.):** Panelden eklenir: tarih, saat, başlık
   (ör. "Cuma akşamı: Türkü gecesi"), isteğe bağlı **bitiş saati**, açıklama ve görsel. Sitede yaklaşan
   etkinlikler tarih sırasıyla listelenir. Bitiş saati varsa o saatte, yoksa ertesi sabah 05:00'te
   otomatik kalkar (uygulayıcı kararı — devam eden konser erken kaybolmasın). Yaklaşan etkinlik yoksa bölüm görünmez.
5. **Organizasyon için teklif al:** Sitede belirgin bir buton → modal form:
   - Organizasyon türü: hazır seçenekler (Düğün, Nişan, Söz, Kına, Asker eğlencesi, Doğum günü,
     Diğer) + "Diğer" seçilince serbest metin alanı. (Şirket etkinliği sahip isteğiyle kaldırıldı.)
   - Tarih (gün) ve süre (serbest metin veya saat seçimi — ör. "4 saat", "20:00–00:00").
   - Ad (isteğe bağlı), **telefon (zorunlu, Türkiye formatı doğrulaması)**, not (isteğe bağlı).
   - Kısa KVKK bilgilendirme metni + onay kutusu (zorunlu). Veri sorumlusu adı: **"Barlas"**
     (sahip kararı; panel Ayarlar'dan değiştirilebilir). Metin, taleplerin admin silene kadar
     saklandığını söyler.
   - Telefon: cep ve sabit hat kabul edilir (uygulayıcı kararı).
   - Gönderince teşekkür mesajı. Talep panelde "Talepler" sekmesinde görünür.
6. **Talepler (panel):** Liste, en yeni üstte. Her talepte tür, tarih, süre, ad, telefon (tıklayınca
   `tel:` ile arar), not, geliş zamanı. Durum: **Yeni / Arandı**; ayrıca silinebilir.
   Yeni talep sayısı sekme başlığında rozet olarak görünür.
7. **Adisyon (panel):**
   - İki masa grubu (sahip kararı): **Salon** masaları (1..N, panel ayarı, varsayılan 20) ve
     **Bahçe** masaları ("Bahçe 1".."Bahçe M", ayrı panel ayarı, varsayılan 0). Liste görünümünde iki
     ayrı başlık altında ızgara; açık masalar renkli ve anlık tutarıyla görünür. Masa kimliği gruba
     göre benzersiz olmalı (ör. `s-4`, `b-2`) — "Salon 4" ile "Bahçe 4" karışmaz.
   - Masaya dokun → masa detayı: sipariş satırları (adet × ürün, satır tutarı), anlık toplam.
   - **Ürün ekleme:** üstte **arama kutusu** (yazdıkça anında filtreler, Türkçe büyük/küçük harf
     duyarsız, "kunefe" ↔ "künefe" gibi aksan duyarsız olması tercih edilir) + altında kategorili ürün
     listesi. Ürüne dokunmak masaya 1 adet ekler; aynı ürün tekrar eklenirse adedi artar.
     Satırda adet −/+ ve sil var. Yalnızca "Satışta" olan ürünler eklenebilir.
   - Siparişe ürünün **o anki fiyatı** kopyalanır; sonradan menü fiyatı değişse açık hesap değişmez.
   - **Masayı kapat** → toplamı büyük gösteren onay ekranı → **Ödendi** → masa boşalır, kayıt
     "Ödenenler"e düşer (masa no, açılış/kapanış zamanı, satırlar, toplam).
   - **İş günü 05:00'te döner** (sahip kararı): 05:00'ten önce kapanan masalar önceki iş gününe
     yazılır. "Bugün", günlük toplam, `tabs/paid/<iş-günü>` anahtarı ve gün seçici bu kurala göre.
   - **Ödenenler:** gün seçici (varsayılan bugünün iş günü), o günün kapanan masaları listesi ve günün toplamı.
   - **Geri al** (sahip kararı): ödenen her kayıtta "Geri al" → kayıt ödenenlerden çıkar, masa aynı
     siparişlerle yeniden açılır (o masa o an doluysa satırlar mevcut hesaba eklenir — uygulayıcı kararı).
   - **Masayı taşı / birleştir** (sahip kararı): açık masanın tüm siparişlerini başka bir masaya taşır;
     hedef masa doluysa satırlar birleştirilir (aynı ürün + aynı fiyat → adet toplanır).
   - Adisyon yalnızca **yayındaki** (kaydedilmiş) menüyü/fiyatları kullanır, kaydedilmemiş taslağı değil
     (uygulayıcı kararı).
   - Oturum servis ortasında dolarsa giriş ekranı çıkar; yeniden girişten sonra yarım kalan işlem
     kaybolmadan tamamlanır (uygulayıcı kararı).
   - Adisyon işlemleri **anında kaydedilir** (menüdeki gibi "Kaydet" butonu yok). Kayıt başarısız olursa
     açık bir hata gösterilir ve işlem tekrar denenebilir; veri sessizce kaybolmaz.
   - Telefon ekranında rahat kullanılabilir (büyük dokunma alanları).
8. **Kuş bakışı salon planı (adisyon içinde):**
   - Masalar ekranında **Liste | Plan** geçiş düğmesi. Tek plan, yalnızca **salon**; bahçe masaları
     planda **yer almaz** (sahip kararı). Plan görünümünde bahçe masalarına erişim için planın altında
     küçük bir "Bahçe" düğme şeridi gösterilir (uygulayıcı kararı; liste görünümüne dönmeden erişim).
   - Planda masalar konumlarında; açık masalar listedeki gibi renkli + anlık tutar. Masaya dokunmak
     aynı masa detayını açar.
   - **Planı düzenle** modu: masaları sürükle-bırak; sabit öğeler ekle/sürükle/sil — Kapı, Kasa,
     Tuvalet, Bar, Sahne (+ serbest etiketli öğe). Masa şekli kare/yuvarlak seçilebilir. Kaydet/İptal.
   - Konumlar ekran boyutundan bağımsız (oransal koordinat) saklanır; telefon ve PC'de aynı plan
     ölçeklenerek görünür. Sürükleme dokunmatikte de çalışır (pointer events).
   - Salon masa sayısı artınca yeni masalar planın kenarında "yerleşmemiş" bekler; azalınca fazla
     masalar plandan kalkar. Açık hesabı olan masa sayı azaltılarak silinemez (uyarı verilir).
9. **Menü yönetimi (panel):** Mevcut yetenekler korunur (kategori/ürün ekle-sil-sırala, fiyat, favori,
   satışta, toplu % fiyat güncelleme, kafe bilgileri) + **ürün fotoğrafı ekle/değiştir/kaldır**.
   Fotoğraf telefondan doğrudan çekilip/seçilip yüklenebilmeli; yüklemeden önce tarayıcıda
   küçültülür (uzun kenar ~1200px, JPEG/WebP, hedef < ~300 KB).
10. **Görsel kimlik:** `barlasicon.jpg` logo olarak kullanılır (menü başlığı, admin giriş ekranı,
   favicon/paylaşım görseli). Tüm site — müşteri sayfası **ve** panel — logonun paletine göre
   yeniden düzenlenir: koyu antrasit/kömür zemin, bronz–bakır vurgular, altın/krem metin, sıcak
   ahşap tonları. Mevcut turuncu tema tamamen kalkar. Hava: sıcak, müzikli, akşam mekânı.
   Kontrast WCAG AA'yı sağlamalı.

## 3. Hedef olmayanlar (bu revizyonda yok)

- Özel alan adı (site bitince ayrıca konuşulacak).
- Birden fazla kullanıcı / rol / garson hesabı. Tek admin, her şeye erişir.
- Eşzamanlı düzenleme çakışma çözümü (aynı anda tek kişi kullanıyor).
- İndirim, hesap bölme (masa birleştirme/taşıma hariç — o var), kısmi ödeme, ödeme yöntemi (nakit/kart) takibi, fiş yazdırma.
- Online sipariş, müşterinin masadan sipariş vermesi, garson çağır.
- WhatsApp/harita butonları, alerjen etiketleri, İngilizce menü (önerildi, seçilmedi).
- Stok takibi, raporlama/grafikler (günlük toplam dışında).
- SMS/e-posta/WhatsApp bildirim (talep yalnızca panelde görünür).

## 4. Anti-hedefler (çalışsa bile başarısızlık sayılır)

- Müşteri sayfasından admin paneline herhangi bir iz/link.
- Fotoğrafsız üründe boş kutu, gri alan veya "fotoğraf yok" ikonu.
- Süresi geçmiş kampanyanın/etkinliğin sitede görünmesi.
- Adisyonda bir siparişin sessizce kaybolması veya masanın tutarının yanlış hesaplanması.
- Telefonda kullanılamayacak kadar küçük/sıkışık panel.
- Bunların sahibine aylık ek maliyet çıkarması veya yeni bir hesap/servis gerektirmesi.

## 5. Kısıtlar

- **Altyapı aynı kalır:** Netlify (statik `public/` + Netlify Functions) + Netlify Blobs. Ücretsiz katman.
  Yeni harici servis/hesap yok. Build adımı yok (sade HTML/CSS/JS); README'deki yükleme akışı
  neredeyse aynı kalmalı. Bağımlılık eklemek gerekirse minimum ve gerekçeli.
- Kimlik doğrulama mevcut `ADMIN_USER` / `ADMIN_PASSWORD` + HMAC oturum mekanizmasıyla sürer.
- Netlify Functions istek gövdesi ~6 MB sınırı → görseller istemcide küçültülüp yüklenir.
- Saat dilimi **Europe/Istanbul**. "Bugün", kampanya bitişi, etkinlik geçmişi bu dilime göre.
- Para birimi TRY, `tr-TR` biçimi. Kuruş hesabı kayan nokta hatası vermemeli (kuruş tamsayı ile
  hesaplamak veya her adımda yuvarlamak).
- Halka açık uç noktalar (talep formu) kötüye kullanıma karşı: alan uzunluk sınırları, honeypot alanı,
  basit hız sınırı (ör. aynı IP'den dakikada birkaç talep).
- KVKK: telefon toplandığı için formda aydınlatma metni + açık onay.

## 6. Yaklaşımlar

| | Yaklaşım | Artı | Eksi |
|---|---|---|---|
| **A (seçilen)** | Mevcut sistemi genişlet: sade HTML/JS + Netlify Functions + Netlify Blobs | Ücretsiz, yeni hesap yok, mevcut kod ve yükleme akışı korunur, hızlı | Çok kullanıcılı/büyük ölçek için değil (gerek yok) |
| B | Çerçeve (Next/SvelteKit) + ayrı veritabanı (Supabase) ile yeniden yazım | Büyümeye daha uygun | Baştan yazım, yeni hesap ve yönetim, olası maliyet; bugünkü ihtiyaç için ağır |
| C | Adisyon için hazır POS uygulaması + menü için bu site | Adisyon hazır gelir | Aylık ücret; menü iki yerde güncellenir |

Seçim: **A**. Sahip "tek kasa, aynı anda tek kişi" dedi; A'nın tek zayıflığı bu yüzden önemsiz.
Seçim uygulayıcının kararıdır (sahip teknik kararları devretti).

## 7. Kararlaştırılanlar (nasıl)

- **Veri yerleşimi (Netlify Blobs, store `barlas`)** — öneri, uygulayıcı ayrıntıyı netleştirebilir:
  - `menu` — mevcut menü belgesi; ürünlere isteğe bağlı `image` (görsel anahtarı) alanı eklenir.
    `settings` (masa sayısı) ayrı anahtar veya `menu.cafe` altında.
  - `campaigns`, `events` — liste belgeleri. Süresi geçenler **okuma anında sunucuda filtrelenir**
    (zamanlanmış görev gerekmez); panel geçmişleri de görebilir/silebilir.
  - `requests/<id>` — her talep ayrı anahtar (halka açık yazma tek belgeyi ezmesin).
  - `floorplan` — salon planı (masa konum/şekil + sabit öğeler).
  - `tabs/open` — açık masalar; `tabs/paid/<YYYY-MM-DD>/<id>` — ödenen kayıtlar (güne göre listelenebilir).
  - `img/<id>` — görseller; `/img/<id>` yolundan uzun önbellek başlıklarıyla sunulur. Silinen/değişen
    ürünün eski görseli temizlenir.
- **Panel yapısı:** üstte sekmeler — **Adisyon**, **Menü**, **Kampanyalar**, **Etkinlikler**,
  **Talepler**, **Ayarlar** (kafe bilgileri, salon/bahçe masa sayısı, KVKK işletme adı). Adisyon varsayılan açılış sekmesi.
  Menü sekmesi mevcut "Kaydet ve Yayınla" modelini korur; diğerleri öğe bazında anında kaydeder.
- **Müşteri sayfası sırası:** logo/başlık → kampanya şeridi (varsa) → yaklaşan etkinlikler (varsa)
  → "Organizasyon için teklif al" butonu → kategori çipleri + arama (yapışkan) → menü → alt bilgi.
  Teklif butonu ayrıca sayfa boyunca kolay erişilebilir olmalı (ör. alt köşede sabit buton).
- **Testler:** `node --test` ile sunucu tarafı doğrulama/iş mantığı (menü, kampanya süre filtresi,
  talep doğrulama, adisyon toplamları) için birim testleri eklenir.

## 8. Uygulama aşamaları (her aşama sonunda sahip siteyi dener)

1. **Görsel kimlik + menü:** logo, yeni palet (müşteri sayfası ve panel), kategorili yeni menü
   tasarımı, ürün fotoğrafı yükleme ve gösterimi, panelin sekmeli yapıya geçmesi.
2. **Kampanyalar + etkinlik takvimi + organizasyon formu + Talepler sekmesi.**
3. **Adisyon:** salon + bahçe masaları, arama kutulu sipariş girişi, masayı kapat/ödendi, geri al,
   taşı/birleştir, ödenenler ve günlük toplam (05:00 iş günü).
4. **Kuş bakışı salon planı:** Liste/Plan geçişi, plan düzenleyici, sabit öğeler.

## 9. Uygulayıcıya bırakılanlar

- Yazı tipleri (logonun klasik/serif havasına uygun bir başlık fontu + okunaklı gövde fontu),
  tam renk değerleri, kart/şerit/modal tasarımı, ikonlar, animasyonlar.
- Logodan türetilecek favicon ve küçük boyutlu sürümler (logo 1080×1080 JPG, koyu zeminli).
- API uç noktalarının adları ve şekli, Blobs anahtar ayrıntıları, hız sınırının uygulanma şekli.
- Arama algoritmasının ayrıntısı (aksan duyarsızlığı dahil).
- KVKK metninin kısa taslağı (sahip sonra hukuki olarak gözden geçirebilir).
- README'nin yeni özelliklere göre güncellenmesi.
