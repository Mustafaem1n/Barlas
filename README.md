# Barlas — Dijital Menü

Barlas logosu renklerinde (antrasit, bronz, krem) kafe menüsü + kullanıcı adı/şifreli yönetim paneli.
Netlify üzerinde ücretsiz çalışır: sunucu ve veritabanı gerekmez.

## Dosyalar

```
public/                  → Yayındaki site
  index.html, app.js     → Müşterinin gördüğü menü (QR ile açılan sayfa)
  site/                  → Kampanya, etkinlik ve teklif formu kodları
  admin.html             → Yönetim paneli (/admin)
  admin/                 → Panelin kodları (her sekme ayrı dosya)
  css/                   → Tasarım (renkler css/tokens.css en üstünde)
  brand/                 → Logo dosyaları
  menu.js                → Başlangıç menüsü (panelden ilk kayıttan sonra kullanılmaz)
netlify/functions/       → Backend: giriş, menü, fotoğraf, kampanya, etkinlik, talepler
netlify/lib/             → Ortak kodlar (oturum, doğrulama, veri deposu)
tests/                   → Otomatik testler
assets/                  → Logonun orijinal dosyası (sitede yayınlanmaz)
docs/                    → Tasarım ve plan belgeleri
netlify.toml             → Netlify ayarları
```

## Canlıya alma (bir kere)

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
