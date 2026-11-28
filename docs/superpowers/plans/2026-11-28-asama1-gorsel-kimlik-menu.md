# Aşama 1 — Görsel Kimlik + Menü + Ürün Fotoğrafları Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Siteyi Barlas logosu ve paletine göre yeniden tasarlamak, müşteri menüsünü kategorili/fotoğraflı hâle getirmek, paneli sekmeli yapıya geçirip ürün fotoğrafı yüklemeyi eklemek.

**Architecture:** Netlify statik `public/` + Netlify Functions + Netlify Blobs (store `barlas`) korunur; build adımı yok. Sunucu tarafında Blobs erişimi test edilebilir olsun diye `netlify/lib/store.mjs` ile sarmalanır. Görseller istemcide küçültülüp `/api/image`'a yüklenir, `/img/<id>`'den sunulur. Panel JS'i tarayıcı-yerel ES modüllerine (`public/admin/*.js`) bölünür; sonraki aşamalar yeni sekme modülü ekleyerek büyür.

**Tech Stack:** Vanilla HTML/CSS/JS (ES modules), Netlify Functions (Node, `.mjs`), `@netlify/blobs` ^8, `node:test`, Google Fonts (Cinzel + Inter).

**Spec:** `docs/superpowers/specs/2026-11-28-barlas-revizyon-design.md` (bu plan §2.1, §2.2, §2.9, §2.10, §7 panel yapısı ve §8 Aşama 1'i kapsar). Aşama 2–4 ayrı planlarla gelecek.

## Global Constraints

- Arayüz dili Türkçe; para `tr-TR` / TRY.
- Müşteri sayfasında (`index.html`, `app.js`) `/admin`'e giden link, buton veya metin **olmaz**.
- Fotoğrafı olmayan üründe fotoğraf alanı **hiç render edilmez** (boş kutu, gri alan, ikon yok). Fotoğraf yüklenemezse (`onerror`) de aynısı.
- Mevcut turuncu tema tamamen kalkar; palet logodan: koyu antrasit zemin, bronz–bakır vurgu, altın/krem metin, sıcak ahşap. Metin kontrastı WCAG AA (normal metin ≥ 4.5:1).
- Yeni harici servis/hesap yok; yeni npm bağımlılığı yok. Build adımı yok.
- Auth mevcut `ADMIN_USER` / `ADMIN_PASSWORD` + HMAC token (`netlify/lib/auth.mjs`) ile.
- Daha önce panelden kaydedilmiş (görsel alanı olmayan) menü sorunsuz okunur ve gösterilir.
- Görsel yükleme: istemcide uzun kenar 1200px, hedef < ~300 KB; sunucu üst sınırı 1.5 MB.

## Review Focus

1. Canlıdaki eski menü (ürünlerde `image` alanı yok) → hem sitede hem panelde hatasız açılır. (Task 1 testi)
2. Ürünün `image` id'si var ama blob silinmiş/eksik → sitede kırık görsel ikonu değil, fotoğrafsız satır görünür. (Task 4 manuel kontrol)
3. iPhone'dan HEIC/çok büyük foto seçimi → küçültme başarısızsa Türkçe hata mesajı, sessiz başarısızlık yok; sunucu > 1.5 MB'ı 413 ile reddeder. (Task 2 testi + Task 6)
4. Oturumsuz `/api/image` POST → 401; geçersiz id ile `/img/...` → 404 (yol dolaşma yok). (Task 2 testi)
5. Bir ürünün fotoğrafı değiştirilip/kaldırılıp kaydedilince eski görsel deposu silinir; yayında hâlâ kullanılan görsel silinmez. (Task 2 testi)

---

## Dosya yapısı

```
netlify/lib/store.mjs          (yeni)  Blobs store erişimi + test için enjeksiyon
netlify/lib/images.mjs         (yeni)  görsel id doğrulama, menüdeki id'ler, yetim görsel silme
netlify/lib/validate.mjs       (değ.)  ürüne `image` alanı
netlify/functions/menu.mjs     (değ.)  store.mjs kullanır, kayıtta yetim görselleri siler
netlify/functions/image.mjs    (yeni)  POST /api/image, GET /img/:id
tests/helpers/fake-store.mjs   (yeni)  bellek içi Blobs taklidi
tests/*.test.mjs               (yeni)
public/img/logo.jpg, logo-sm.jpg, apple-touch-icon.png (yeni, barlasicon.jpg'den)
public/favicon.svg             (değ.)  yeni palet
public/css/tokens.css          (yeni)  renk/yazı/ölçü değişkenleri + ortak öğeler (btn, input)
public/css/site.css            (yeni)  müşteri sayfası
public/css/admin.css           (yeni)  panel
public/style.css               (sil)
public/index.html, app.js      (değ.)  yeni menü tasarımı
public/admin.html              (değ.)  sekmeli iskelet, type=module
public/admin/core.js           (yeni)  el(), api(), oturum, durum çubuğu, sekme yönetimi
public/admin/image.js          (yeni)  resizeImage(), uploadImage()
public/admin/menu-tab.js       (yeni)  ürün/kategori düzenleyici (eski admin.js'ten taşınır)
public/admin/settings-tab.js   (yeni)  kafe bilgileri
public/admin/main.js           (yeni)  giriş akışı + sekmeleri bağlar
public/admin.js                (sil)
scripts/contrast.mjs           (yeni)  palet kontrast kontrolü
```

---

### Task 1: Test altyapısı, store sarmalayıcı, `image` alanı doğrulaması

**Files:**
- Create: `netlify/lib/store.mjs`, `tests/helpers/fake-store.mjs`, `tests/validate.test.mjs`
- Modify: `netlify/lib/validate.mjs:178-190`, `netlify/functions/menu.mjs:9`, `package.json`, `.gitignore` (değişiklik gerekmez, kontrol et)

**Interfaces:**
- Produces:
  - `store(): Store` — `__setStore` çağrılmadıysa `getStore({ name: 'barlas', consistency: 'strong' })`.
  - `__setStore(fake: Store | null): void` — yalnızca testler için.
  - `createFakeStore(): Store` — şu metotları destekler: `get(key, {type:'json'|'arrayBuffer'})` (yoksa `null`), `getWithMetadata(key, {type})` → `{data, metadata} | null`, `set(key, data, {metadata}?)`, `setJSON(key, obj)`, `delete(key)`, `list({prefix})` → `{ blobs: [{ key }] }`. Ek: `fake._keys(): string[]`.
  - `isImageId(v: unknown): boolean` — `/^[a-f0-9]{24}$/` (Task 2'de `netlify/lib/images.mjs`'e konur; Task 1'de validate içinde kullanmak için aynı dosyayı şimdi oluştur, yalnızca bu fonksiyonla).
  - `validateMenu` çıktısında her ürün: `{ id, name, description, price, popular, available, image }`; `image` geçerli id ise o, değilse `''`.

- [ ] **Step 1:** `package.json`'a `"type"` alanı eklenmez (tüm sunucu/test dosyaları `.mjs`); `"scripts": { "test": "node --test tests/" }` ekle. `npm install` çalıştır (`@netlify/blobs` lokal kurulsun; `node_modules/` zaten gitignore'da).
- [ ] **Step 2: Failing testleri yaz** — `tests/validate.test.mjs`:

```js
test('ürün image alanı: geçerli id korunur', () => {
  const m = validateMenu(menuWith({ image: 'a'.repeat(24) }));
  assert.equal(m.categories[0].items[0].image, 'a'.repeat(24));
});
test('ürün image alanı: geçersiz/eksik → boş string', () => {
  for (const image of [undefined, '', '../etc', 'A'.repeat(24), 'a'.repeat(23), 42]) {
    assert.equal(validateMenu(menuWith({ image })).categories[0].items[0].image, '');
  }
});
test('eski menü (image alanı yok) hatasız doğrulanır', () => {
  const old = { cafe: { name: 'Barlas' }, categories: [{ id: 'tatli', name: 'Tatlılar',
    items: [{ id: 'kunefe', name: 'Künefe', description: '', price: 180, popular: true, available: true }] }] };
  assert.equal(validateMenu(old).categories[0].items[0].name, 'Künefe');
});
test('mevcut kurallar: boş ürün adı ve negatif fiyat reddedilir', () => {
  assert.throws(() => validateMenu(menuWith({ name: '' })), /ürünün adı boş/);
  assert.throws(() => validateMenu(menuWith({ price: -1 })), /fiyat geçersiz/);
});
```
(`menuWith(overrides)` aynı dosyada tek kategori/tek ürünlü geçerli menü üreten yardımcı.)

- [ ] **Step 3:** `npm test` → yeni image testleri FAIL.
- [ ] **Step 4:** `netlify/lib/images.mjs` (yalnız `isImageId`), `validate.mjs`'e `image: isImageId(it.image) ? it.image : ''`, `netlify/lib/store.mjs`, `tests/helpers/fake-store.mjs`. `menu.mjs` `getStore(...)` yerine `store()` kullanır.
- [ ] **Step 5:** `npm test` → hepsi PASS.
- [ ] **Step 6: Commit** — `git add package.json package-lock.json netlify tests && git commit -m "test: store sarmalayıcı, node:test altyapısı, ürün image alanı"`

---

### Task 2: Görsel API'si ve yetim görsel temizliği

**Files:**
- Create: `netlify/functions/image.mjs`, `tests/image.test.mjs`, `tests/menu.test.mjs`
- Modify: `netlify/lib/images.mjs`, `netlify/functions/menu.mjs:56-77`

**Interfaces:**
- Consumes: `store()`, `__setStore`, `createFakeStore`, `isImageId`, `createToken` (auth.mjs).
- Produces:
  - `POST /api/image` — `Authorization: Bearer <token>`, gövde ham bayt, `Content-Type` ∈ `image/jpeg|image/webp|image/png`. Yanıtlar: `201 {id, url: '/img/<id>'}`; `401` oturumsuz; `415` başka tür; `413 {error:'Fotoğraf çok büyük (en fazla 1,5 MB)'}` > 1 500 000 bayt; `400` boş gövde. Anahtar `img/<id>`, metadata `{ type }`. id = `crypto.randomBytes(12).toString('hex')`.
  - `GET /img/:id` — `isImageId` değilse veya blob yoksa `404`; varsa `200`, `Content-Type` metadata'dan, `Cache-Control: public, max-age=31536000, immutable`.
  - `config = { path: ['/api/image', '/img/:id'] }`; id `context.params.id`'den.
  - `imageIds(menu): Set<string>` — menüdeki tüm boş olmayan `item.image`'lar.
  - `deleteOrphanImages(st, prevMenu, nextMenu): Promise<string[]>` — prev'de olup next'te olmayan id'lerin `img/<id>` anahtarlarını siler, silinen id'leri döner. `prevMenu` null olabilir.
  - `menu.mjs` PUT: kayıttan **sonra** `deleteOrphanImages(st, previous, menu)` çağırır; temizlik hatası kaydı başarısız saymaz (`catch` + yut).

- [ ] **Step 1: Failing testleri yaz** — `tests/image.test.mjs`: her testte `__setStore(createFakeStore())`, `process.env.ADMIN_USER/ADMIN_PASSWORD` ayarla, handler'ı `new Request(...)` ve `{ params }` context ile çağır.
  - `yükleme oturumsuz → 401`
  - `geçerli jpeg yükleme → 201, id 24 hex, store'da img/<id> var`
  - `image/gif → 415`
  - `1_500_001 bayt → 413`
  - `boş gövde → 400`
  - `GET /img/<yüklenen id> → 200, aynı baytlar, Content-Type image/jpeg, Cache-Control immutable içerir`
  - `GET /img/../menu ve /img/<24 hex ama yok> → 404`

  `tests/menu.test.mjs`:
  - `kayıtta kaldırılan fotoğraf silinir, kalan korunur` — store'a `img/aaa…`(24) ve `img/bbb…` koy, prev menüde iki ürün a ve b, PUT ile yalnız b'li menü kaydet → `img/aaa…` yok, `img/bbb…` var.
  - `ilk kayıt (prev null) hata vermez`.
- [ ] **Step 2:** `npm test` → FAIL (modül yok).
- [ ] **Step 3:** `image.mjs` ve `images.mjs` fonksiyonlarını uygula; `menu.mjs`'e temizliği ekle. Gövde boyutunu `await req.arrayBuffer()` sonrası `byteLength` ile kontrol et.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: ürün fotoğrafı yükleme/sunma API'si ve yetim görsel temizliği"`

---

### Task 3: Marka dosyaları ve tasarım değişkenleri

**Files:**
- Create: `public/img/logo.jpg` (800px), `public/img/logo-sm.jpg` (320px), `public/img/apple-touch-icon.png` (180px), `public/css/tokens.css`, `scripts/contrast.mjs`
- Modify: `public/favicon.svg`
- Move: `barlasicon.jpg` → `assets/barlasicon.jpg` (kaynak dosya, yayınlanmaz)

**Interfaces:**
- Produces (`tokens.css` `:root`, sonraki tüm CSS bunları kullanır):

```
--bg #14110f; --surface #1d1915; --surface-2 #26201b; --border #3a3027;
--text #f3e6d0; --muted #a8977f; --accent #c8893f; --accent-soft #e0b36a;
--accent-dim rgba(200,137,63,.16); --wood #8a5a34; --on-accent #1a120b;
--danger #e5675a; --ok #7fbf6a; --radius 14px;
--display 'Cinzel', Georgia, serif; --body 'Inter', system-ui, sans-serif;
```
  Ortak sınıflar `tokens.css`'te: `.btn`, `.btn.primary`, `.btn.ghost`, `.icon-btn`, `.hidden`/`[hidden]`, form `input/select/textarea` taban stili (`.form` kapsamında). Font linki: `https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=Inter:wght@400;500;600;700&display=swap`.
  - `scripts/contrast.mjs` — `node scripts/contrast.mjs` çalıştırınca şu çiftlerin oranını yazar ve biri < 4.5 ise `exit 1`: text/bg, text/surface, muted/bg, muted/surface, accent/bg, accent-soft/surface, on-accent/accent, danger/surface.

- [ ] **Step 1:** `node scripts/contrast.mjs` yaz ve çalıştır → tüm çiftler ≥ 4.5 (değilse yalnız ilgili tonu koyulaştır/açıklaştır ve `tokens.css`'i buna göre yaz).
- [ ] **Step 2:** Görselleri `sips` ile üret: `sips -Z 800 -s format jpeg -s formatOptions 82 assets/barlasicon.jpg --out public/img/logo.jpg` (benzer şekilde 320px ve 180px png). Her biri < 120 KB olmalı (`ls -l`).
- [ ] **Step 3:** `favicon.svg`: koyu `--bg` zemin, Cinzel'e yakın serif "B" `--accent-soft`, turuncu nokta yok.
- [ ] **Step 4: Commit** — `git commit -m "feat: Barlas logo dosyaları, yeni palet ve tasarım değişkenleri"`

---

### Task 4: Müşteri menüsünün yeniden tasarımı

**Files:**
- Modify: `public/index.html`, `public/app.js`
- Create: `public/css/site.css`
- (`public/style.css` bu task'te silinmez, panel hâlâ kullanıyor; Task 5 siler. `index.html` artık `tokens.css` + `site.css` yükler.)

**Interfaces:**
- Consumes: `tokens.css`, `/img/<id>`, `GET /api/menu`, `window.MENU` yedeği.
- Produces (Aşama 2 bu yuvalara kampanya/etkinlik/teklif butonu yerleştirecek): `index.html`'de hero'dan sonra, toolbar'dan önce boş `<section id="campaigns" hidden></section>` ve `<section id="events" hidden></section>`; `<body>` sonunda boş `<div id="floating-actions"></div>`.

Tasarım kararları (uygulayıcı ayrıntıyı belirler):
- Hero: `logo.jpg` (görsel `alt="Barlas"`, genişlik ~ min(72vw, 340px), kenarları zemine yumuşak karışsın — radial mask/gölge), altında slogan. "Kahve · Tatlı · Atıştırmalık" eyebrow kalkar; çalışma saatleri hero'da küçük satır.
- Toolbar (yapışkan): kategori çipleri + arama korunur, aktif çip `--accent` zemin `--on-accent` yazı.
- Kategori başlığı Cinzel, bronz ince süs çizgisi.
- Ürün: fotoğraflıysa satır `.item.has-photo` → solda 84×84 (≥ 600px ekranda 104×104) yuvarlatılmış köşeli kapak görsel (`object-fit: cover`, `loading="lazy"`, `decoding="async"`, `width/height` attr). Fotoğrafsızsa aynı satır yalnız metin, görsel için yer ayrılmaz.
- `img` `error` olayında: `img.remove()` + `li.classList.remove('has-photo')`.
- Favori rozeti `--accent-dim`/`--accent-soft`; "Tükendi" soluk.
- Alt bilgi Cinzel logo yazısı + adres/saat/telefon/Instagram (mevcut mantık).
- Head: `apple-touch-icon`, `og:image` = `/img/logo.jpg`, `theme-color` = `--bg`.

- [ ] **Step 1:** `index.html` + `site.css` + `app.js` güncelle. `app.js` render'ında ürün `image` varsa `/img/${item.image}`.
- [ ] **Step 2: Doğrulama** — `npx netlify-cli dev` (port 8888) aç; tarayıcıda 375px ve 1280px genişlikte:
  - menü.js'teki başlangıç menüsü kategorili görünür, çipler kaydırmayla aktifleşir, arama çalışır;
  - geçici olarak `menu.js`'te bir ürüne `image: 'f'.repeat(24)` (var olmayan) ver → satır fotoğrafsız, kırık ikon yok; geri al;
  - sayfada `admin` kelimesi geçmiyor: `grep -i admin public/index.html public/app.js` → boş.
- [ ] **Step 3: Commit** — `git commit -m "feat: müşteri menüsü Barlas temasıyla yeniden tasarlandı, ürün fotoğrafları"`

---

### Task 5: Panelin modüllere ve sekmelere bölünmesi + yeni tema

**Files:**
- Modify: `public/admin.html`
- Create: `public/admin/core.js`, `public/admin/menu-tab.js`, `public/admin/settings-tab.js`, `public/admin/main.js`, `public/css/admin.css`
- Delete: `public/admin.js`, `public/style.css`

**Interfaces:**
- Produces (`core.js`, sonraki aşamaların tüm sekmeleri bunu kullanır):
  - `el(tag, props?, children?) → HTMLElement` (mevcut admin.js'teki ile aynı davranış)
  - `api(method, url, body?, {raw?: Blob, contentType?: string}?) → Promise<any>` — token ekler; 401'de `onUnauthorized` tetikler ve `Error('unauthorized')` fırlatır; `raw` verilirse gövde JSON değil ham gönderilir.
  - `setStatus(message, kind?: ''|'ok'|'warn'|'error')`
  - `session` — `{ get token(), set(token), clear() }` (sessionStorage `barlas_admin_token`).
  - `registerTab({ id, label, mount(container): void, onShow?(): void, isDirty?(): boolean, save?(): Promise<void> })` ve `showTab(id)`; sekme düğmeleri `#tabs` içine, içerik `#tab-<id>` paneline. `isDirty()` true olan sekmeler beforeunload ve çıkış uyarısına katılır. Ctrl/Cmd+S aktif sekmenin `save`'ini çağırır.
  - Paylaşılan menü durumu: `menuState` — `{ menu, dirty, load(): Promise<void>, save(): Promise<void>, markDirty() }`; Menü ve Ayarlar sekmeleri aynı `menu` nesnesini düzenler, "Kaydet ve Yayınla" ikisini birlikte yayınlar.
- Sekmeler (bu aşamada): **Menü** (varsayılan), **Ayarlar**. (Aşama 2: Kampanyalar, Etkinlikler, Talepler; Aşama 3'te Adisyon eklenip varsayılan olur.)
- "Kaydet ve Yayınla" butonu üst barda kalır; yalnız menü/ayar değişikliği varken etkin.
- Giriş ekranı: `logo-sm.jpg` + "Yönetim Paneli", yeni palet.
- `admin.html`: `<script type="module" src="admin/main.js">`; `menu.js` hâlâ klasik script olarak önce yüklenir (`window.MENU` başlangıç menüsü).

- [ ] **Step 1:** Mevcut `admin.js` davranışını birebir taşı (kategori/ürün ekle-sil-sırala, favori/satışta, toplu % güncelleme Menü sekmesinde; kafe bilgileri Ayarlar sekmesinde; doğrulama ve hata vurgulama; oturum düşünce değişiklik korunur).
- [ ] **Step 2:** `admin.css` — yeni paletle; mobilde (≤ 760px) sekmeler yatay kaydırılabilir, dokunma alanları ≥ 40px.
- [ ] **Step 3: Doğrulama** — `netlify dev`, `.env` ile `ADMIN_USER=test ADMIN_PASSWORD=test`:
  - `/admin` → logolu giriş; yanlış şifre hata, doğru şifre panel;
  - Menü sekmesinde fiyat değiştir → "Kaydedilmemiş değişiklikler var"; Ayarlar'a geç, slogan değiştir; Kaydet → `/` sayfasında ikisi de görünür;
  - toplu %10 + 5₺ yuvarlama çalışır; boş ürün adıyla kaydet → kırmızı vurgu + mesaj;
  - sayfa yenile → oturum sürer; Çıkış → giriş ekranı.
  - `npm test` → PASS.
- [ ] **Step 4: Commit** — `git commit -m "refactor: panel sekmeli modül yapısına geçti, Barlas teması"`

---

### Task 6: Panelde ürün fotoğrafı ekleme/değiştirme/kaldırma

**Files:**
- Create: `public/admin/image.js`
- Modify: `public/admin/menu-tab.js`, `public/css/admin.css`

**Interfaces:**
- Consumes: `api(..., {raw, contentType})`, `POST /api/image`, `/img/<id>`.
- Produces:
  - `resizeImage(file: File, maxSide = 1200, quality = 0.82): Promise<Blob>` — `createImageBitmap` (yoksa `<img>` + objectURL) → canvas → `toBlob('image/webp')`; tarayıcı webp üretemezse (`blob.type !== 'image/webp'`) `image/jpeg`. Okunamayan dosyada `Error('Bu fotoğraf okunamadı. JPG veya PNG deneyin.')`.
  - `uploadImage(file: File): Promise<string>` (id) — resize → `api('POST','/api/image',null,{raw:blob, contentType: blob.type})`.

- [ ] **Step 1:** Ürün satırına fotoğraf hücresi: fotoğraf yoksa küçük "+ Foto" düğmesi (gizli `<input type="file" accept="image/*">` tetikler; telefonda kamera/galeri seçeneği tarayıcıdan gelir); varsa 48×48 küçük önizleme, tıklayınca "Değiştir / Kaldır" seçenekleri. Yükleme sırasında hücrede "Yükleniyor…" ve satır kilitli değil; bitince `item.image = id`, `markDirty()`. Hata → `setStatus(err.message, 'error')`.
- [ ] **Step 2:** Mobil yerleşimde fotoğraf hücresi ad alanının solunda.
- [ ] **Step 3: Doğrulama** (`netlify dev`):
  - 4–8 MB'lık telefon fotoğrafı yükle → ağ sekmesinde POST gövdesi < 400 KB, önizleme görünür; Kaydet → müşteri sayfasında foto görünür;
  - fotoğrafı Kaldır → Kaydet → müşteri sayfasında satır fotoğrafsız, boş kutu yok; `/img/<eski id>` → 404;
  - `.txt` dosyası seç → Türkçe hata mesajı;
  - fotoğrafsız ürünler sitede değişmeden metin satırı.
- [ ] **Step 4: Commit** — `git commit -m "feat: panelden ürün fotoğrafı yükleme"`

---

### Task 7: README ve aşama sonu kontrolü

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** README: dosya yapısı (yeni klasörler), "Ürün fotoğrafı ekleme" kısa kullanım adımı, lokal deneme (`npm install`, `npx netlify-cli dev`, `.env` örneği — `.env` gitignore'a eklenir), `npm test`. Kurulum adımları (GitHub → Netlify → env değişkenleri) aynen kalır; "barlas klasörünün içindeki her şey" ifadesine `assets/` ve `docs/` yüklemenin zararsız olduğu notu.
- [ ] **Step 2:** `.gitignore`'a `.env` ekle.
- [ ] **Step 3: Son kontrol** — `npm test` PASS; `node scripts/contrast.mjs` PASS; `grep -ri "ff7a1a\|--orange" public/` → boş; `grep -i admin public/index.html public/app.js` → boş; 375px'te müşteri sayfası ve panel ekran görüntüsü alınıp sahibine gösterilir.
- [ ] **Step 4: Commit** — `git commit -m "docs: README aşama 1 güncellemesi"`
