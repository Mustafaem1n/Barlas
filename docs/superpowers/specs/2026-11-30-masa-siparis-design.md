# Barlas — Boş Masa Durumu ve Masadan Sipariş Tasarım Belgesi

Tarih: 2026-11-30
Durum: Sahip içeriği onayladı ("doğru anlamışsın, başla"); teknik kararlar uygulayıcıya ait.

## 1. Amaç ve neden

Barlas okey konseptli bir kafe olacak. Sahip iki yeni özellik istiyor:

1. **Boş masa durumu:** Müşteri siteyi açınca kaç masanın boş olduğunu görsün (gelmeden önce yer var mı bakabilsin).
2. **Masadan sipariş:** Her masaya özel QR. Müşteri okutunca yalnızca o masaya ait bir sayfa açılır,
   menüden ürün seçip sipariş isteği gönderir. İstek kasadaki bilgisayarda açık duran admin paneline
   düşer ("Masa 4: 2 Çay, 1 Kaşarlı Tost"); kasiyer onaylayınca ürünler o masanın adisyonuna eklenir.
   Oyun sırasında kimse kalkmak istemez — okey kafede bu en çok işe yarayan şey.

Ne zaman kullanılacakları belli olmadığından **iki özellik de panelden ayrı ayrı açılıp kapatılır.**

Sahip teknik değil, teknik kararlar uygulayıcıya bırakıldı. Arayüz dili Türkçe.

## 2. Hedefler

1. **Ayarlar → iki açma/kapama düğmesi:** "Boş masa durumu" ve "Masadan sipariş". Varsayılan: ikisi de **kapalı**.
   Değişiklik düğmeye basınca hemen kaydedilir (menünün "Kaydet ve Yayınla"sından bağımsız).
2. **Boş masa durumu (açıkken):** Sitenin başında (logo/slogan altında) "Şu an 5 masa boş" / "Şu an boş masa yok".
   Boş masa = salon + bahçe masalarından **açık adisyonu olmayanlar** (satırı olan açık hesap = dolu).
   Sayfa açıkken dakikada bir güncellenir. Kapalıyken bu satır hiç görünmez.
3. **Masa QR'ı:** Ayarlar'da masa sayılarının olduğu bölümde **"Sipariş için QR üret"** düğmesi.
   Basınca her masa (salon + bahçe) için bir PNG üretilir ve hepsi **tek zip** olarak iner
   (`Barlas-masa-QR.zip` içinde `Masa 1.png`, `Bahçe 2.png` …). PNG'de QR + altında masa adı +
   "Sipariş vermek için okutun" yazısı, yazdırmaya uygun.
4. **Masaya özel sipariş sayfası** (`/masa?t=<gizli kod>`):
   - Üstte "Masa 4". Menü kategorileri, ürünler ve fiyatlar; ürüne +/− ile adet. Tükendi ürünler seçilemez.
   - Alt çubukta sepet özeti → "Sipariş gönder". İsteğe bağlı kısa not (ör. "şekersiz").
   - Ayrıca **"Garson çağır"** ve **"Hesap istiyorum"** düğmeleri.
   - Gönderince "Siparişiniz alındı, onay bekleniyor"; kasiyer onaylayınca "Onaylandı ✓", reddedince "Sipariş onaylanmadı, garsona danışın".
5. **Panelde istekler:** Yeni sekme **"Siparişler"** (rozetle bekleyen sayısı). Yeni istek geldiğinde
   hangi sekmede olunursa olsun sesli uyarı + sayfa başlığında sayı + üstte kısa bildirim.
   - Sipariş kartı: masa, saat, ürünler × adet, tutar, not → **Onayla** (adisyona ekler) / **Reddet**.
   - Garson çağrısı / hesap isteği kartı: → **Tamam** (görüldü).
6. **Kod yenileme:** Ayarlar'da masa seçip "Bu masanın QR'ını yenile" → o masanın eski QR'ı çalışmaz olur,
   yeni QR PNG olarak iner.

## 3. Hedef olmayanlar

- Müşterinin ödeme yapması, müşteri hesabı/girişi, masa rezervasyonu.
- Kasiyerin onaylamadan önce siparişi düzenlemesi (yanlışsa reddeder, ya da onaylayıp adisyondan düzeltir).
- Gerçek zamanlı bağlantı (WebSocket); kısa aralıklı sorgulama yeterli.
- Salon planında bekleyen siparişleri gösterme.

## 4. Kesinlikle olmaması gerekenler (anti-hedefler)

- **Ana site (barlascafe.vercel.app) asla kapanmaz.** Menü, kampanyalar, etkinlikler, teklif formu her zaman çalışır.
  Açma/kapama yalnızca bu iki yeni özelliği etkiler; yeni özelliklerin hata vermesi ana menüyü bozamaz
  (boş masa isteği başarısız olursa satır sessizce gizlenir).
- **Siparişler masalar arasında karışmaz:** sipariş yalnızca QR'daki gizli kodun ait olduğu masaya yazılır.
- **Herkes sipariş sayfasına giremez:** adres tahmin edilebilir değil (`masa=4` yok); kod bilinmeden sayfa açılmaz,
  başka masa adına sipariş verilemez.
- **Kapalıyken sunucu da reddeder:** "Masadan sipariş" kapalıyken QR sayfası "Bu hizmet şu an kullanılamıyor"
  der ve sunucu gelen istekleri kabul etmez (yalnızca arayüzde gizlemek yetmez).
- Hiçbir sipariş kasiyer onaylamadan adisyona eklenmez.

## 5. Kısıtlar

- Barındırma: Vercel (Hobby) + Upstash Redis (ücretsiz plan). `api/` altında şu an 10 fonksiyon var;
  Hobby planın 12 fonksiyon sınırı yüzünden **en fazla 2 yeni fonksiyon** eklenir.
- Redis ücretsiz kota: sürekli açık panelin sorgulaması ucuz olmalı (her sorguda tek okuma).
  `store.list()` Redis'te SCAN yaptığından sorgulamada kullanılmaz.
- Derleme adımı yok: site düz JS, panel ES modülleri. Yeni bağımlılık sunucuya eklenmez.
- Mevcut desenler: `netlify/functions/*.mjs` iş kodu + `api/*.js` Vercel köprüsü; ortak kurallar `public/shared/`;
  testler `node --test`, sahte depo `tests/helpers`.

## 6. Yaklaşımlar

**Seçilen — mevcut yapıya iki uç nokta + sorgulama:** Herkese açık `/api/table` (boş masa sayısı, QR kodu
doğrulama, istek gönderme, istek durumu) ve girişli `/api/orders` (listele, onayla/reddet, özellik ayarları,
QR kodları). Panel, bekleyen istekleri tek bir "sürüm" anahtarını sorgulayarak izler; değiştiyse listeyi çeker.
QR ve zip tarayıcıda üretilir (sunucu bağımlılığı yok).

Elenenler:
- *Gerçek zamanlı (WebSocket/SSE, Pusher vb.):* Vercel sunucusuz fonksiyonlarda uzun bağlantı tutmak zor,
  dış servis ve hesap gerekir; 10–15 sn gecikme kafede sorun değil.
- *QR/zip'i sunucuda üretmek:* sunucuya npm bağımlılığı ve ek fonksiyon gerekir; tarayıcıda canvas ile kolay.
- *Masa numarasını QR'a açık yazmak (`?masa=4`) + PIN:* müşteriye ek adım; gizli kod daha basit ve güvenli.

## 7. Tasarım (uygulayıcı kararları)

### 7.1 Veri (Redis anahtarları)

| Anahtar | İçerik |
|---|---|
| `features` | `{ freeTables: bool, tableOrders: bool }` — yoksa ikisi de `false` |
| `tables/tokens` | `{ "s-4": "<kod>", "b-1": "<kod>" }` — kod: 16 rastgele bayt, base64url (22 karakter) |
| `orders/<id>` | tek istek (aşağıda) |
| `orders/index` | bekleyen + son 24 saatteki isteklerin kimlik listesi (en fazla 200) |
| `orders/rev` | her yeni istek/karar sonrası artan sayı (panel bunu sorgular) |

İstek: `{ id, table, label, kind: 'order'|'waiter'|'bill', lines: [{ itemId, name, price, qty }], note,
total (kuruş), status: 'new'|'approved'|'rejected'|'done', createdAt, decidedAt }`.
`id` = `YYYYMMDDHHmmss-<6 hex>` (talepler gibi). Fiyat ve ad, **sipariş anındaki yayındaki menüden** sunucuda
alınır (istemcinin gönderdiği fiyat dikkate alınmaz).

### 7.2 `/api/table` (herkese açık) — `netlify/functions/table.mjs` + `api/table.js`

- `GET /api/table` → boş masa: `features.freeTables` kapalıysa `{ enabled: false }`; açıksa
  `{ enabled: true, free, total }` (masa listesi `tabs/settings`, dolular `tabs/open` içinde satırı olanlar).
- `GET /api/table?t=<kod>` → `tableOrders` kapalıysa `{ enabled: false }`; kod geçersiz / masa artık yoksa
  404 "Bu QR kodu geçersiz"; geçerliyse `{ enabled: true, table, label }`.
- `GET /api/table?t=<kod>&id=<istek>` → o masaya ait isteğin `{ status }`'u (başka masanınkine 404).
- `POST /api/table` `{ t, kind, lines?, note? }` → özellik kapalıysa 403 "Bu hizmet şu an kullanılamıyor";
  kod geçersizse 404; `order` için: 1–15 satır, adet 1–20, ürün yayındaki menüde ve satışta olmalı; not ≤ 120 karakter.
  Kötüye kullanım sınırı: aynı masa kodu için 10 dakikada en fazla 8 istek (IP'den bağımsız; masadaki herkes aynı kodu kullanır).
  Yanıt `{ id }`.

### 7.3 `/api/orders` (giriş gerekli) — `netlify/functions/orders.mjs` + `api/orders.js`

- `GET /api/orders?rev=<n>` → `{ rev }`; `rev` değişmişse ayrıca `{ items, features }` (bekleyenler + son 24 saat;
  24 saati geçmiş ve bekleyen olmayanlar bu sırada temizlenir).
- `POST /api/orders` `{ action, ... }`:
  - `approve {id}` → yalnızca `new` sipariş; satırları adisyon kurallarıyla (`addItem`) masanın açık hesabına ekler,
    durumu `approved` yapar. Masa artık yoksa 409. Tekrar onay → 409 "Bu istek zaten işlendi".
  - `reject {id}` → `rejected`. `done {id}` → çağrı/hesap için `done`.
  - `features {freeTables, tableOrders}` → kaydeder, `{ features }` döner.
  - `tokens` → mevcut tüm masalar için kod (eksik olanlara yeni kod üretilir), `{ tokens: { "s-1": {kod, label} … } }`.
  - `renew {table}` → o masaya yeni kod, `{ table, token, label }`.

Adisyon `tabs/open` anahtarı panel ile sunucu arasında oku-değiştir-yaz yapılıyor; onay da aynı şekilde yazar
(mevcut adisyonla aynı risk seviyesi). Onaydan sonra panel adisyon durumunu yeniden yükler.

### 7.4 Site — boş masa satırı

`public/site/free-tables.js` (modül): `/api/table`'ı çağırır; `enabled` ise `.hero` içine
"🟢 Şu an 5 masa boş" / "Şu an boş masa yok" yazar; dakikada bir (sayfa görünürken) yeniler.
Hata → satır gizli. `index.html`'e tek `<script type="module">` eklenir; `app.js`'e dokunulmaz.

### 7.5 Sipariş sayfası

`public/masa.html` + `public/site/table-order.js` + mevcut `site.css`'e eklenen stiller. `vercel.json` ve
`netlify.toml`'a `/masa → /masa.html`. Sayfa `noindex`. Akış: kodu doğrula → menüyü `/api/menu`'den çek →
ürün listesi + sepet → gönder → isteğin durumunu 5 sn'de bir sor (en fazla 15 dk). Sepet `sessionStorage`'da
tutulur (sayfa yenilenince kaybolmasın). Kapalı/geçersiz durumda yalnızca açıklama + "Menüye göz at" linki (`/`).

### 7.6 Panel

- `public/panel/orders-tab.js`: "Siparişler" sekmesi (rozet = bekleyen sayısı), kartlar ve Onayla/Reddet/Tamam.
  Sorgulama: giriş yapılınca başlar; `tableOrders` açıkken **10 sn**, kapalıyken 2 dk; yalnızca `rev` okunur.
  Yeni istek → Web Audio ile kısa "ding" (ses dosyası yok), `document.title` başına "(2)", üstte bildirim.
  Tarayıcı sesi kullanıcı etkileşimi olmadan çalmazsa sekmede "🔔 Sesli uyarıyı aç" düğmesi görünür.
  Onaydan sonra `barlas:tabs-changed` olayı → adisyon sekmesi durumu yeniden yükler.
- `settings-tab.js`: yeni "Masa Özellikleri" bölümü (iki anahtar düğme + açıklama). Masa sayıları bölümüne
  "Sipariş için QR üret" ve masa seçici + "QR'ı yenile".
- QR üretimi: `qrcode-generator` (MIT, Kazuhiko Arase) tek dosya olarak `public/vendor/qrcode.js`'e kopyalanır,
  gerektiğinde yüklenir. PNG: canvas (QR + masa adı + yazı). Zip: `public/shared/zip.mjs` — sıkıştırmasız (STORE)
  zip yazıcı + CRC32, UTF-8 dosya adları; node testinde doğrulanır.
  QR adresi: `${location.origin}/masa?t=<kod>`.

### 7.7 Testler

Sunucu uç noktaları için `node --test`: özellik kapalı → ret; geçersiz kod → 404; başka masanın isteğine erişilemez;
fiyat sunucudan alınır; onay adisyona ekler ve tekrar onay reddedilir; sınır aşımı 429; boş masa sayımı;
zip çıktısının yapısı (yerel başlık, merkezi dizin, CRC). Vercel köprüsü testine iki yeni dosya.

## 8. Uygulayıcıya kalanlar

Görsel ayrıntılar (mevcut tasarım dilinde: antrasit/bronz/krem, `tokens.css`), metinlerin son hâli,
PNG ölçüleri (yazdırmaya uygun, ~1000 px).
