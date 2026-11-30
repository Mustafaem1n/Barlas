# Boş Masa Durumu ve Masadan Sipariş — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Panelden açılıp kapatılan iki özellik: sitede boş masa sayısı ve masaya özel QR ile sipariş/çağrı (kasiyer onayıyla adisyona eklenir).

**Architecture:** İki yeni sunucu fonksiyonu: herkese açık `/api/table` ve girişli `/api/orders`. Ortak kurallar `netlify/lib/orders.mjs` içinde. Site tarafında bağımsız iki modül (boş masa satırı, `/masa` sipariş sayfası), panelde yeni "Siparişler" sekmesi ve Ayarlar eklemeleri. QR + zip tarayıcıda üretilir.

**Tech Stack:** Node ES modülleri, Vercel fonksiyonları (`api/*.js` köprüsü) + Upstash Redis, düz JS/ES modülü ön yüz, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-30-masa-siparis-design.md`

## Global Constraints

- Ana site (`/`, `/api/menu`, kampanya/etkinlik/teklif formu) özellikler kapalıyken de, yeni uç noktalar hata verse de aynen çalışır. `public/app.js`'e dokunulmaz.
- `features` yoksa `{ freeTables: false, tableOrders: false }`.
- `api/` altında en fazla 2 yeni dosya: `api/table.js`, `api/orders.js` (Hobby 12 fonksiyon sınırı).
- Sorgulamada `store.list()` kullanılmaz; panel yalnızca `orders/rev` okur.
- Masa kodu: 16 rastgele bayt base64url (22 karakter), regex `^[A-Za-z0-9_-]{22}$`.
- Sipariş: 1–15 satır, adet 1–20 tam sayı, not ≤ 120 karakter; fiyat/ad sunucuda yayındaki menüden.
- Sınır: aynı masa için 10 dakikada en fazla 8 POST → 429 "Çok fazla istek gönderildi, biraz bekleyin".
- Metinler: kapalı → "Bu hizmet şu an kullanılamıyor"; geçersiz kod → "Bu QR kodu geçersiz"; tekrar karar → "Bu istek zaten işlendi".
- Tüm arayüz metinleri Türkçe; görünüm `public/css/tokens.css` değişkenleriyle.
- Commit mesajları Türkçe, `feat(...)`/`test(...)` biçiminde; doğrudan `main` üzerinde, push yok.

## Review Focus

- Masa sayısı azaltıldıktan sonra eski masanın QR'ı okutulur → "Bu QR kodu geçersiz" (Task 2 testi).
- Sipariş bekliyorken o masanın kodu yenilenir → eski kodla durum sorgusu 404, panelde sipariş yine onaylanabilir (Task 2/3 testleri).
- İki sekmede aynı sipariş arka arkaya onaylanır → ikincisi 409, adisyonda ürün bir kez (Task 3 testi).
- Siparişteki ürün sonradan menüden silinir/tükenir, sonra onaylanır → kayıttaki ad/fiyatla eklenir (Task 3 testi).
- `tabs/open`'da satırı olmayan (boş) masa kaydı → boş sayılır (Task 1 testi).

---

### Task 1: Ortak kurallar — `netlify/lib/orders.mjs`

**Files:**
- Create: `netlify/lib/orders.mjs`
- Test: `tests/orders-lib.test.mjs`

**Interfaces:**
- Consumes: `tableIds`, `tableLabel`, `kurus` (`public/shared/tabs-logic.mjs`)
- Produces:
  - `normalizeFeatures(input) → { freeTables: boolean, tableOrders: boolean }`
  - `newToken() → string` (22 karakter), `TOKEN_RE`
  - `freeCount(settings, open) → { free: number, total: number }`
  - `buildOrder({ kind, lines, note }, menu) → { kind, lines: [{itemId,name,price,qty}], note, total }` — hata: Türkçe mesajlı `Error`
  - `findTableByToken(tokens, settings, t) → string|null` (masa artık yoksa null)
  - `createRequest(st, { table, kind, lines, note, total }) → record` — `orders/<id>` yazar, `orders/index`'e ekler, `orders/rev`'i artırır
  - `bumpRev(st) → number`, `loadIndex(st) → string[]`

- [ ] **Step 1: Failing testler yaz**

```js
test('normalizeFeatures varsayılan kapalı', () => {
  assert.deepEqual(normalizeFeatures(null), { freeTables: false, tableOrders: false });
  assert.deepEqual(normalizeFeatures({ freeTables: 1, tableOrders: 'x' }), { freeTables: true, tableOrders: false });
});
test('newToken 22 karakter base64url ve benzersiz', () => { /* TOKEN_RE eşleşir, 100 kod hepsi farklı */ });
test('freeCount: satırı olan açık masa dolu, boş kayıt boş', () => {
  const open = { 's-1': { lines: [{ qty: 1 }] }, 's-2': { lines: [] }, 's-9': { lines: [{ qty: 1 }] } };
  assert.deepEqual(freeCount({ salon: 3, garden: 1 }, open), { free: 3, total: 4 }); // s-9 masa listesinde yok, sayılmaz
});
test('buildOrder: fiyat ve ad menüden, istemcinin fiyatı yok sayılır', () => {
  const menu = { categories: [{ items: [{ id: 'cay', name: 'Çay', price: 15, available: true }, { id: 'tost', name: 'Tost', price: 120, available: false }] }] };
  const o = buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 2, price: 1 }], note: ' şekersiz ' }, menu);
  assert.deepEqual(o.lines, [{ itemId: 'cay', name: 'Çay', price: 15, qty: 2 }]);
  assert.equal(o.total, 3000); assert.equal(o.note, 'şekersiz');
  assert.throws(() => buildOrder({ kind: 'order', lines: [{ itemId: 'tost', qty: 1 }] }, menu), /satışta değil/);
  assert.throws(() => buildOrder({ kind: 'order', lines: [] }, menu), /en az bir ürün/);
  assert.throws(() => buildOrder({ kind: 'order', lines: [{ itemId: 'cay', qty: 21 }] }, menu), /adet/);
  assert.throws(() => buildOrder({ kind: 'order', lines: Array(16).fill({ itemId: 'cay', qty: 1 }) }, menu), /en fazla 15/);
  assert.deepEqual(buildOrder({ kind: 'waiter' }, menu), { kind: 'waiter', lines: [], note: '', total: 0 });
  assert.throws(() => buildOrder({ kind: 'x' }, menu), /Geçersiz istek/);
});
test('buildOrder: aynı ürün iki satır → adetler birleşir', () => { /* [{cay,1},{cay,2}] → qty 3 */ });
test('findTableByToken: masa sayısı azalınca eski kod geçersiz', () => {
  const tokens = { 's-5': 'A'.repeat(22) };
  assert.equal(findTableByToken(tokens, { salon: 5, garden: 0 }, 'A'.repeat(22)), 's-5');
  assert.equal(findTableByToken(tokens, { salon: 4, garden: 0 }, 'A'.repeat(22)), null);
  assert.equal(findTableByToken(tokens, { salon: 5, garden: 0 }, 'bozuk'), null);
});
test('createRequest: kayıt + index + rev', async () => { /* setup() fake store; rev 1 → 2; index içerir; status 'new', label 'Masa 4' */ });
```

- [ ] **Step 2: Çalıştır, başarısız olduğunu gör** — `node --test tests/orders-lib.test.mjs` → FAIL (modül yok)
- [ ] **Step 3: Uygula.** Kimlik `requests.mjs`'teki `stamp` + 3 rastgele bayt hex. Index en fazla 200 kimlik (eski uçtan kesilir). Token karşılaştırmasında masa `tableIds(settings)` içinde olmalı.
- [ ] **Step 4: Testler geçer** — `node --test tests/orders-lib.test.mjs` → PASS
- [ ] **Step 5: Commit** — `feat(sipariş): ortak kurallar (özellikler, masa kodu, sipariş doğrulama)`

### Task 2: Herkese açık `/api/table`

**Files:**
- Create: `netlify/functions/table.mjs`, `api/table.js`
- Modify: `tests/vercel-api.test.mjs` (köprü testi)
- Test: `tests/table-api.test.mjs`

**Interfaces:**
- Consumes: Task 1'in tümü; `store()`, `json()`; anahtarlar `features`, `tables/tokens`, `tabs/settings`, `tabs/open`, `menu`
- Produces (HTTP, spec 7.2):
  - `GET /api/table` → `{enabled:false}` | `{enabled:true, free, total}`
  - `GET /api/table?t=` → `{enabled:false}` | 404 | `{enabled:true, table, label}`
  - `GET /api/table?t=&id=` → `{status}` | 404
  - `POST /api/table {t, kind, lines?, note?}` → 201 `{id}` | 400 | 403 | 404 | 429
  - Sınır anahtarı: `ratelimit/table/<masa>` (zaman damgası listesi)

- [ ] **Step 1: Failing testler** (`setup()` ile, `features`/`tables/tokens`/`tabs/settings`/`menu` doğrudan fake store'a yazılarak)

```js
test('boş masa: kapalıyken enabled false, açıkken sayı', ...);         // {salon:3}, s-1 dolu → {enabled:true, free:2, total:3}
test('sipariş kapalı: GET ?t= enabled false, POST 403 "Bu hizmet şu an kullanılamıyor"', ...);
test('geçersiz kod: GET 404, POST 404 "Bu QR kodu geçersiz"', ...);
test('POST sipariş → 201, kayıt doğru masaya ve sunucu fiyatıyla', ...); // orders/<id>.table === 's-4', price menüden
test('durum: kendi masasının isteği görünür, başka masanın kodu ile 404', ...);
test('kod yenilenince eski kodla durum sorgusu 404', ...);              // tables/tokens değiştir → eski t ile GET ?id → 404
test('10 dakikada 9. POST → 429; 10 dk sonra tekrar 201', ...);          // mock.timers Date
test('menü hiç kaydedilmemişse sipariş 409 "Menü henüz hazır değil"', ...);
```

Köprü testi: `api('table')` `GET` → 200 `{enabled:false}`.

- [ ] **Step 2: Çalıştır** — `node --test tests/table-api.test.mjs` → FAIL
- [ ] **Step 3: Uygula** — `requests.mjs` desenini izle (gövde ≤ 10 000 karakter, JSON hatası 400). Önce özellik kontrolü, sonra kod, sonra sınır, sonra `buildOrder`. `api/table.js` = `api/menu.js` köprüsünün aynısı. Yanıtlarda `Cache-Control: no-store` (`json()` zaten veriyor mu kontrol et).
- [ ] **Step 4: Testler geçer** — `npm test` → tümü PASS
- [ ] **Step 5: Commit** — `feat(sipariş): herkese açık /api/table (boş masa, QR doğrulama, istek gönderme)`

### Task 3: Girişli `/api/orders`

**Files:**
- Create: `netlify/functions/orders.mjs`, `api/orders.js`
- Modify: `tests/vercel-api.test.mjs`
- Test: `tests/orders-api.test.mjs`

**Interfaces:**
- Consumes: Task 1; `addItem`, `tableIds`, `tableLabel`, `normalizeSettings` (tabs-logic)
- Produces (HTTP, spec 7.3):
  - `GET /api/orders?rev=n` → `{rev}` veya `{rev, items, features}` (items: bekleyenler önce, sonra yeniden eskiye)
  - `POST {action:'approve'|'reject'|'done', id}` → `{item}` (+ approve için `{open}`)
  - `POST {action:'features', freeTables, tableOrders}` → `{features}`
  - `POST {action:'tokens'}` → `{tokens: {[table]: {token, label}}}`
  - `POST {action:'renew', table}` → `{table, token, label}`

- [ ] **Step 1: Failing testler**

```js
test('girişsiz 401', ...);
test('rev değişmediyse yalnızca {rev}; değiştiyse items + features', ...);
test('onay: satırlar masanın adisyonuna eklenir, durum approved, rev artar', ...); // tabs/open['s-4'].lines[0].qty === 2
test('ikinci onay 409 "Bu istek zaten işlendi", adisyonda ürün bir kez', ...);
test('ürün menüden silinmiş olsa da kayıttaki ad/fiyatla eklenir', ...);
test('masa artık yoksa onay 409', ...);
test('reject → rejected, adisyona dokunmaz; done yalnızca waiter/bill için', ...);
test('features kaydedilir ve normalize edilir', ...);
test('tokens: eksik masalara kod üretir, mevcutları korur; renew yalnız o masayı değiştirir', ...);
test('24 saatten eski ve bekleyen olmayan istekler GET sırasında silinir; bekleyen kalır', ...);
```

- [ ] **Step 2: Çalıştır** → FAIL
- [ ] **Step 3: Uygula** — Onay: `tabs/open` oku → her satır için `addItem(open, table, {id:itemId,name,price}, qty, now)` → yaz → kaydı güncelle → `bumpRev`. Temizlik yalnızca `rev` değiştiğinde (tam liste okunurken) yapılır.
- [ ] **Step 4: Testler geçer** — `npm test` → PASS
- [ ] **Step 5: Commit** — `feat(sipariş): girişli /api/orders (onay, özellik ayarları, masa kodları)`

### Task 4: Zip yazıcı — `public/shared/zip.mjs`

**Files:**
- Create: `public/shared/zip.mjs`
- Test: `tests/zip.test.mjs`

**Interfaces:**
- Produces: `crc32(bytes: Uint8Array) → number`, `makeZip(files: {name: string, data: Uint8Array}[]) → Uint8Array` (STORE, UTF-8 bayrağı 0x0800)

- [ ] **Step 1: Failing testler**

```js
test('crc32 bilinen değer', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926));
test('makeZip: imzalar, dosya sayısı, Türkçe ad, veri aynen', () => {
  const z = makeZip([{ name: 'Bahçe 2.png', data: new Uint8Array([1, 2, 3]) }, { name: 'Masa 1.png', data: new Uint8Array([4]) }]);
  // ilk 4 bayt 0x04034b50 (LE), sonda EOCD 0x06054b50, EOCD'deki toplam kayıt = 2,
  // merkezi dizindeki ad UTF-8 'Bahçe 2.png', yerel başlıktan sonra veri [1,2,3]
});
```

Ek doğrulama: Python ile (`python3 -c "import zipfile..."`) testin ürettiği bir zip'i açıp `testzip()` → None (bir kerelik, adım 4'te).

- [ ] **Step 2–4:** çalıştır FAIL → uygula → PASS
- [ ] **Step 5: Commit** — `feat(sipariş): bağımlılıksız zip yazıcı`

### Task 5: Sitede boş masa satırı

**Files:**
- Create: `public/site/free-tables.js`
- Modify: `public/index.html` (hero içine `<p class="free-tables" id="freeTables" hidden></p>` + modül script), `public/css/site.css`

**Interfaces:** Consumes `GET /api/table`.

- [ ] **Step 1:** Modül: yükle, `enabled` ise "🟢 Şu an N masa boş" / "Şu an boş masa yok" (free 0 ise yeşil nokta yerine gri), değilse gizle; `setInterval` 60 sn, yalnızca `document.visibilityState === 'visible'`; her hata → gizle.
- [ ] **Step 2: Elle doğrula** — `npx netlify dev` yoksa: fake veriyle `node` sunucu yerine tarayıcıda `fetch` taklidi gereksiz; canlıya çıkmadan önce yerel `vercel dev` yoksa Task 9'daki canlı kontrol yeterli. `npm test` → PASS (dokunulmayan testler bozulmadı).
- [ ] **Step 3: Commit** — `feat(site): boş masa durumu satırı`

### Task 6: `/masa` sipariş sayfası

**Files:**
- Create: `public/masa.html`, `public/site/table-order.js`
- Modify: `public/css/site.css`, `vercel.json` (`{ "source": "/masa", "destination": "/masa.html" }`), `netlify.toml` (aynı yönlendirme)

**Interfaces:** Consumes `GET /api/table?t=`, `GET /api/menu`, `POST /api/table`, `GET /api/table?t=&id=`; `el` (`public/site/dom.js`).

- [ ] **Step 1: Sayfa iskeleti** — `noindex`, logo küçük, başlıkta masa adı; durumlar: yükleniyor / kapalı ("Bu hizmet şu an kullanılamıyor") / geçersiz ("Bu QR kodu geçersiz, garsona danışın") — ikisinde de "Menüye göz at" → `/`.
- [ ] **Step 2: Ürün listesi + sepet** — kategoriler sırayla, ürün satırında ad, fiyat, −/adet/+; tükendi ürün soluk ve düğmesiz. Sepet `sessionStorage['barlas_cart_'+t]`. Alt sabit çubuk: "N ürün · toplam" + "Sipariş gönder"; açılan özet: satırlar, not alanı (120), Gönder.
- [ ] **Step 3: Gönder + durum** — 201 → sepet temizlenir, "Siparişiniz alındı, onay bekleniyor"; 5 sn'de bir durum (15 dk'ya kadar): approved → "Onaylandı ✓", rejected → "Sipariş onaylanmadı, garsona danışın". Hata mesajı sunucudan geleni gösterir (403/404/429).
- [ ] **Step 4: Garson çağır / Hesap istiyorum** düğmeleri (onay penceresiyle) → `{kind:'waiter'|'bill'}` → "Garsona iletildi".
- [ ] **Step 5: Elle doğrula** Task 9'da; `npm test` PASS.
- [ ] **Step 6: Commit** — `feat(site): masaya özel sipariş sayfası`

### Task 7: Panel — Ayarlar (özellikler + QR)

**Files:**
- Create: `public/vendor/qrcode.js` (npm `qrcode-generator@2.0.4` paketinin `qrcode.js`'i, lisans başlığıyla), `public/panel/qr.js`
- Modify: `public/panel/settings-tab.js`, `public/css/admin.css`

**Interfaces:**
- Consumes: `POST /api/orders` `features`/`tokens`/`renew`; `makeZip` (Task 4); `window.qrcode` (vendor, `<script>` ile tembel yüklenir)
- Produces: `qrPng(url: string, label: string) → Promise<Uint8Array>` ve `downloadBlob(bytes, filename, type)` (`public/panel/qr.js`); olay `barlas:features` (`detail: features`) — Task 8 dinler

- [ ] **Step 1: "Masa Özellikleri" bölümü** — iki onay kutusu tarzı anahtar: "Boş masa durumu (sitede kaç masanın boş olduğu görünür)", "Masadan sipariş (masa QR'ları çalışır)". Değişince hemen `features` POST, "Kaydedildi ✓"; hata → eski hâle dön. Yükleme `GET /api/orders?rev=-1`'den.
- [ ] **Step 2: QR üret** — masa bölümüne "Sipariş için QR üret": `tokens` → her masa için `qrPng(`${location.origin}/masa?t=${token}`, label)` → `makeZip` → `Barlas-masa-QR.zip`. PNG 1000×1200: beyaz zemin, QR (hata düzeltme M), altında masa adı (kalın) ve "Sipariş vermek için okutun".
- [ ] **Step 3: QR yenile** — masa seçici + "Bu masanın QR'ını yenile" (onay: "Eski QR çalışmaz olacak") → `renew` → tek PNG indir.
- [ ] **Step 4: Doğrula** — `node -e` ile `public/vendor/qrcode.js` yüklenebiliyor (UMD `module.exports`), `npm test` PASS.
- [ ] **Step 5: Commit** — `feat(panel): masa özellikleri anahtarları ve QR üretimi`

### Task 8: Panel — "Siparişler" sekmesi ve uyarılar

**Files:**
- Create: `public/panel/orders-tab.js`
- Modify: `public/panel/main.js` (sekme kaydı + `startOrderPolling()`), `public/panel/adisyon-tab.js` (`barlas:tabs-changed` → `loadState()`), `public/css/admin.css`, `README.md` (kullanım notu)

**Interfaces:**
- Consumes: `GET/POST /api/orders`; `registerTab`, `api`, `el`, `session` (core.js); olay `barlas:features`
- Produces: `ordersTab`, `startOrderPolling()`; olay `barlas:tabs-changed`

- [ ] **Step 1: Sekme** — `id:'orders'`, label "Siparişler", rozet = bekleyen sayısı (Talepler rozetinin yaptığı gibi). Kartlar: masa, saat (İstanbul), tür; sipariş için satırlar ve toplam (`fmtKurus`), not. Bekleyen sipariş: Onayla / Reddet; çağrı/hesap: Tamam. Altta "Son 24 saat" (soluk). Hata mesajı karttan gösterilir; 409 → listeyi yenile.
- [ ] **Step 2: Sorgulama** — giriş sonrası başlar; `tableOrders` açıkken 10 sn, kapalıyken 120 sn; giriş ekranındayken sorma. `rev` arttıysa ve yeni `new` kimlik varsa: Web Audio "ding" (iki kısa ton), başlık "(N) Barlas — Yönetim Paneli", üst bildirim "Masa 4: yeni sipariş" (tıklayınca sekmeye gider). `AudioContext.state === 'suspended'` ise sekmede "🔔 Sesli uyarıyı aç" düğmesi.
- [ ] **Step 3: Onaydan sonra** `window.dispatchEvent(new Event('barlas:tabs-changed'))`; adisyon sekmesi dinleyip `loadState()`.
- [ ] **Step 4:** README "Günlük kullanım" altına iki özellik ve QR kısa anlatım.
- [ ] **Step 5:** `npm test` PASS
- [ ] **Step 6: Commit** — `feat(panel): siparişler sekmesi, sesli uyarı, adisyona onay`

### Task 9: Uçtan uca doğrulama

- [ ] **Step 1:** `npm test` → tümü PASS.
- [ ] **Step 2:** Yerel sunucu: `npx vercel dev` çalışmazsa, Playwright/tarayıcı ile `public/` statik + fake API mümkün değilse kullanıcıdan push onayı alıp canlıda doğrula: özellikler kapalıyken `/` aynen çalışıyor, `/masa?t=x` "kullanılamıyor"; açınca boş masa satırı görünür, QR zip iner, QR adresiyle sipariş gönderilir, panelde ses + kart, onay adisyona ekler; sonra özellikleri sahibin istediği hâle (kapalı) geri getir.
- [ ] **Step 3:** Push yalnızca kullanıcı isterse.
