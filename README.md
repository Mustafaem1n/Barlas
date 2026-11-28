# Barlas — Dijital Menü

Siyah-turuncu temalı kafe menüsü + kullanıcı adı/şifreli yönetim paneli.
Netlify üzerinde ücretsiz çalışır: sunucu ve veritabanı gerekmez.

## Dosyalar

```
public/                  → Yayındaki site
  index.html, app.js     → Müşterinin gördüğü menü
  admin.html, admin.js   → Yönetim paneli (/admin)
  menu.js                → Başlangıç menüsü (panelden ilk kayıttan sonra kullanılmaz)
  style.css              → Tasarım (renkler en üstteki :root içinde)
netlify/functions/       → Backend: giriş (/api/login) ve menü kaydetme (/api/menu)
netlify/lib/             → Ortak kodlar (oturum, doğrulama)
netlify.toml             → Netlify ayarları
```

## Canlıya alma (bir kere)

### 1. Kodu GitHub'a yükle
1. https://github.com adresinde ücretsiz hesap aç.
2. Sağ üstte **+ → New repository** → isim: `barlas-menu` → **Private** seç → **Create repository**.
3. Açılan sayfada **"uploading an existing file"** linkine tıkla.
4. `barlas` klasörünün **içindeki her şeyi** (public, netlify klasörleri, netlify.toml, package.json, README.md) sürükle bırak → **Commit changes**.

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

Telefon ya da bilgisayardan `/admin`'e gir → ürün ekle / fiyat değiştir / sil → **Kaydet ve Yayınla**.
Menü anında güncellenir. Her kayıtta bir önceki menü yedek olarak saklanır.

## Şifre değiştirme

Netlify → Environment variables → `ADMIN_PASSWORD`'ü değiştir → Trigger deploy.
Eski oturumlar otomatik olarak geçersiz olur.
