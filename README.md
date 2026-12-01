# Barlas — Dijital Menü

Barlas logosu renklerinde (antrasit, bronz, krem) kafe menüsü + kullanıcı adı/şifreli yönetim paneli.
Vercel (veya Netlify) üzerinde ücretsiz çalışır.

## Dosyalar

```
public/                  → Yayındaki site
  index.html, app.js     → Müşterinin gördüğü menü (QR ile açılan sayfa)
  site/                  → Kampanya, etkinlik ve teklif formu kodları
  shared/                → Hem sitenin/panelin hem sunucunun kullandığı ortak kurallar (adisyon, arama)
  admin.html             → Yönetim paneli (/admin)
  panel/                 → Panelin kodları (her sekme ayrı dosya)
  css/                   → Tasarım (renkler css/tokens.css en üstünde)
  brand/                 → Logo dosyaları
  menu.js                → Başlangıç menüsü (panelden ilk kayıttan sonra kullanılmaz)
netlify/functions/       → Backend: giriş, menü, fotoğraf, kampanya, etkinlik, talepler, adisyon, plan
api/                     → Vercel giriş dosyaları (netlify/functions'taki kodu çalıştırır)
vercel.json              → Vercel ayarları
netlify/lib/             → Ortak kodlar (oturum, doğrulama, veri deposu)
tests/                   → Otomatik testler
assets/                  → Logonun orijinal dosyası (sitede yayınlanmaz)
docs/                    → Tasarım ve plan belgeleri
netlify.toml             → Netlify ayarları
```

## Vercel'de yayınlama (önerilen)

> Not: Bazı internet hatlarındaki "Güvenli İnternet" filtresi `*.netlify.app` adreslerini engelliyor;
> `*.vercel.app` adresleri açılıyor. Bu yüzden site Vercel'de yayınlanıyor. (Netlify ayarları da duruyor.)

1. https://vercel.com adresine **GitHub ile giriş yap** (Continue with GitHub).
2. **Add New… → Project** → `Barlas` deposunu **Import** et.
3. Açılan sayfada hiçbir ayarı değiştirme (Framework Preset: **Other**) → **Deploy**.
   İlk yayın veri deposu olmadan açılır; panelin çalışması için 4–5. adımları yap.
4. Projede **Storage** sekmesi → **Create Database** → **Upstash for Redis** (Marketplace) → ücretsiz planı seç →
   **Create** → projeye bağla (**Connect**). Gerekli ayarlar (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) kendiliğinden eklenir.
5. **Settings → Environment Variables** → ekle:
   - `ADMIN_USER` → kullanıcı adın
   - `ADMIN_PASSWORD` → güçlü bir şifre
6. **Deployments** → en üstteki yayının **⋯** menüsü → **Redeploy** (ayarların geçerli olması için).
7. Kullan:
   - Menü: `https://PROJE-ADIN.vercel.app`
   - Panel: `https://PROJE-ADIN.vercel.app/admin`
   - Panelde **Menü** sekmesinde bir kez **Kaydet ve Yayınla**'ya bas (adisyon bunun ardından çalışır).

Proje adını **Settings → General → Project Name** ile `barlas` gibi yaparsan adres `barlas.vercel.app` olur.
GitHub'a her gönderilen değişiklik Vercel'de kendiliğinden yayına girer.

## Netlify'da yayınlama (alternatif)

### 1. Kodu GitHub'a yükle
1. https://github.com adresinde ücretsiz hesap aç.
2. Sağ üstte **+ → New repository** → isim: `barlas-menu` → **Private** seç → **Create repository**.
3. Açılan sayfada **"uploading an existing file"** linkine tıkla.
4. `Barlas` klasörünün **içindeki her şeyi** (public, netlify, tests, assets, docs, scripts klasörleri, netlify.toml, package.json, package-lock.json, README.md) sürükle bırak → **Commit changes**. `node_modules` ve `.env` yüklenmez.

### 2. Netlify'a bağla
1. https://app.netlify.com adresine **GitHub ile giriş yap**.
2. **Add new site → Import an existing project → GitHub** → `barlas-menu` reposunu seç.
3. Ayarlar otomatik gelir, dokunma → **Deploy**.

### 3. Kullanıcı adı ve şifreyi tanımla
1. Netlify'da sitende: **Site configuration → Environment variables → Add a variable**.
2. Şunları ekle:
   - `ADMIN_USER` → kullanıcı adın (ör. `barlas`)
   - `ADMIN_PASSWORD` → güçlü bir şifre
3. **Deploys → Trigger deploy → Deploy site** (ayarların geçerli olması için).

### 4. Kullan
- Menü: `https://SITE-ADIN.netlify.app`
- Panel: `https://SITE-ADIN.netlify.app/admin`

Site adını **Site configuration → Change site name** ile `barlas` gibi bir şey yapabilirsin.
Menü adresinden QR kod üretip masalara koy.

## Günlük kullanım

Telefon ya da bilgisayardan `/admin`'e gir → **Menü** sekmesinde ürün ekle / fiyat değiştir / sil → **Kaydet ve Yayınla**.
Kafe adı, slogan, adres, telefon ve saatler **Ayarlar** sekmesinde.

### Ürün fotoğrafı
- Ürün satırının solundaki **+ Foto**'ya dokun → telefondan çek ya da galeriden seç.
  Fotoğraf otomatik küçültülür, beklemen gerekmez.
- Değiştirmek için küçük fotoğrafa dokun, kaldırmak için köşesindeki **✕**'e bas.
- Fotoğrafı olmayan ürün menüde sadece yazı olarak görünür.
- Değişiklik **Kaydet ve Yayınla**'ya basınca menüye yansır.
Menü anında güncellenir. Her kayıtta bir önceki menü yedek olarak saklanır.

### Adisyon (masa hesapları)
- Panel **Adisyon** sekmesiyle açılır. Boş masalar düz, açık masalar bronz renkte ve tutarıyla görünür.
- Masaya dokun → **Ürün ara** kutusuna yaz ("cay", "kunefe" gibi Türkçe harfsiz yazmak da olur) → ürüne dokun.
  Her dokunuş 1 adet ekler; satırdaki **− / +** ile adet, **✕** ile silme.
- Satırdaki **Fiyat** düğmesi bir pencere açar: kaç adede uygulanacağını ve yeni fiyatı **−10 ₺ / +10 ₺** ile seç,
  **Uygula**'ya bas (ör. bol malzemeli waffle 270 → 300). Seçilen adetler "Waffle (+30)" diye ayrı satıra geçer,
  diğerleri menü fiyatında kalır. Aynı ürünün satırları hep alt alta görünür. Fiyat 0'ın altına inmez.
- Her işlem anında kaydedilir; sağ üstte **Kaydedildi ✓** görünür. İnternet koparsa kırmızı uyarı çıkar,
  bağlantı gelince **Tekrar dene**'ye bas — hiçbir sipariş kaybolmaz.
- Masa kalkarken **Masayı kapat** → büyük toplamı göster → **Ödendi**.
- **Taşı / birleştir**: masanın siparişlerini başka masaya taşır; dolu masaya taşırsan siparişler birleşir.
- **Ödenenler**: o günün kapanan masaları ve günün toplamı. Gün sabah **05:00**'te değişir
  (gece 01:00'de kapanan masa önceki güne yazılır). Yanlışlıkla kapatılan masayı **Geri al** ile yeniden aç.
- Masa sayılarını (salon ve bahçe) **Ayarlar → Masalar**'dan değiştir.
- **Liste / Plan**: masalar ekranının üstünden kuş bakışı salon planına geçebilirsin; seçimin telefonda hatırlanır.
  Planda masaya dokununca aynı sipariş ekranı açılır. Bahçe masaları planın altındaki şeritte.
- **Planı düzenle**: masaları ve yerleri parmağınla/fareyle sürükle. **+ Kapı, + Kasa, + Tuvalet, + Bar, + Sahne, + Diğer**
  ile yer ekle; bir masaya dokunup **Kare/Yuvarlak**, bir yere dokunup **Büyüt/Küçült/Sil**. Seçtiğin her şeyi
  **⟲ / ⟳** ile 15'er derece döndürebilirsin (masa dönse de numarası düz kalır). Bitince **Kaydet**
  (vazgeçmek için **İptal**). Salon masa sayısını artırırsan yeni masalar "Yerleşmemiş" şeridinde bekler:
  düzenle modunda seçip planda koymak istediğin yere dokun. Plan bilgisayarda kurmak için daha rahattır.
- Adisyon, menünün **yayındaki** fiyatlarını kullanır; menüyü en az bir kez **Kaydet ve Yayınla** ile kaydetmiş olmalısın.

### Kampanyalar
- **Kampanyalar** sekmesi → **+ Yeni kampanya** → başlık, açıklama, bitiş tarihi (ve istersen saati), isteğe bağlı görsel → **Kaydet**.
- Kampanya sitenin girişinde kart olarak görünür; bitiş zamanı gelince **kendiliğinden** kalkar.
- Sırayı ↑ ↓ ile değiştirebilirsin. Aktif kampanya yoksa sitede bu bölüm hiç görünmez.

### Etkinlikler (canlı müzik takvimi)
- **Etkinlikler** sekmesi → **+ Yeni etkinlik** → başlık (ör. "Cuma akşamı: Türkü gecesi"), tarih, başlangıç saati → **Kaydet**.
- Bitiş saati yazarsan o saatte, yazmazsan ertesi sabah 05:00'te sitede kendiliğinden kalkar.

### Organizasyon talepleri
- Sitedeki **Organizasyon için teklif al** düğmesiyle gelen talepler **Talepler** sekmesine düşer.
  Sekme başlığındaki sayı, henüz aranmamış talep sayısıdır.
- **Ara** düğmesiyle telefondan doğrudan arayabilirsin. Aradıktan sonra **Arandı olarak işaretle**.
- Talepler sen silene kadar saklanır. Formdaki KVKK metninde görünen işletme adını **Ayarlar**'dan değiştirebilirsin.

### Boş masa durumu, masadan sipariş ve paket sipariş
- Üçü de **Ayarlar → Ek Özellikler**'den ayrı ayrı açılıp kapanır (başta kapalı). Düğmeye basınca hemen
  kaydedilir. Menü sitesi bu düğmelerden hiç etkilenmez, her zaman açıktır.
- **Boş masa durumu** açıkken sitenin başında "Şu an 5 masa boş" yazar. Açık adisyonu olmayan masa boş sayılır,
  bu yüzden müşteri oturunca masanın hesabını hemen aç.
- **Masa QR'ları**: **Ayarlar → Masalar → Sipariş için QR üret** → her masanın QR'ı tek zip olarak iner
  (`Masa 1.png`, `Bahce 1.png` …). Yazdırıp masalara koy. Her QR yalnızca kendi masasına sipariş verir;
  adres tahmin edilemez. Tekrar üretmek masalardaki QR'ları değiştirmez.
  Yeni masa eklediysen ya da bir QR yıprandıysa masayı seçip **Bu masanın QR'ını indir** (kod değişmez).
  Bir QR'ın kopyalandığından şüphelenirsen **Bu masanın QR'ını yenile**: eski QR çalışmaz olur, yenisini bas.
- **Masadan sipariş** açıkken müşteri QR'ı okutur, menüden seçip sipariş gönderir; ayrıca **Garson çağır** ve
  **Hesap istiyorum** düğmeleri var. Kapalıyken QR sayfası "Bu hizmet şu an kullanılamıyor" der.
- İstekler panelde **Siparişler** sekmesine düşer (10 saniye içinde). Kasadaki bilgisayarda panel açık dursun:
  yeni istekte ses çalar, sağ altta uyarı çıkar, sekme başlığında sayı görünür. Ses çalmıyorsa panelde bir yere
  tıkla ya da **🔔 Sesli uyarıyı aç**'a bas (tarayıcılar sesi ancak sayfaya dokunulunca açar).
- Siparişte **Onayla — hesaba ekle** → ürünler o masanın adisyonuna eklenir. **Reddet** → eklenmez,
  müşterinin ekranında "onaylanmadı, garsona danışın" yazar. Çağrılarda **Tamam, ilgilenildi**.

### Paket sipariş (kapıda nakit)
- **Ayarlar → Ek Özellikler → Paket sipariş** açıkken sitenin başında **🛵 Paket sipariş** düğmesi çıkar (`/paket`).
  Müşteri menüden seçer, adını, telefonunu ve adresini yazıp gönderir
  (adres serbest: "Camii karşısı, mavi bina" gibi bir tarif de olur). Ödeme kapıda nakit alınır.
- Sayfanın başında **📞 Telefonla sipariş** düğmesi o günün numarasını arar. Numaralar **Ayarlar → Paket için aranacak
  numara**'da: kişileri bir kez ekleyip **Numaraları kaydet**, her gün o gün duran kişinin yanındaki **Bugün**'e dokun
  (hemen kaydedilir). Seçili kişi yoksa kafe telefonu görünür.
- Paket, **Siparişler** sekmesine sesli uyarıyla düşer: adres ve müşteri telefonu (dokununca arar) görünür.
  **Onayla** → "Yoldaki paketler"e geçer (adisyona eklenmez). Kurye dönünce **Teslim edildi — para alındı** →
  sipariş o günün **Ödenenler** listesine "Paket — Ad" olarak yazılır, günün toplamına girer (geri alınamaz).
  **Reddet** → müşterinin ekranında "onaylanmadı, lütfen bizi arayın" yazar. Müşteri kapıda yoksa ya da vazgeçtiyse
  yoldaki paketi **İptal (teslim edilemedi)** ile kapat; Ödenenler'e yazılmaz.
- Sahte siparişe karşı aynı bağlantıdan 10 dakikada en çok 3, toplamda 30 paket kabul edilir.
  Şüpheli siparişte müşteriyi arayıp doğrulayın.

## Şifre değiştirme

Netlify → Environment variables → `ADMIN_PASSWORD`'ü değiştir → Trigger deploy.
Eski oturumlar otomatik olarak geçersiz olur.

## Bilgisayarda deneme (geliştirici için)

```
npm install
printf 'ADMIN_USER=test\nADMIN_PASSWORD=test\n' > .env
npx netlify-cli dev          # http://localhost:8888 ve /admin
npm test                     # otomatik testler
node scripts/contrast.mjs    # renk kontrastı kontrolü
```
