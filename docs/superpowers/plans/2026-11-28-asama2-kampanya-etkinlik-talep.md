# Aşama 2 — Kampanyalar, Etkinlik Takvimi, Organizasyon Talepleri Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sitede süreli kampanya şeridi, yaklaşan etkinlikler ve "Organizasyon için teklif al" formu; panelde Kampanyalar, Etkinlikler, Talepler sekmeleri.

**Architecture:** Aşama 1 yapısı üzerine. Kampanya ve etkinlik listeleri Blobs'ta tek belge (`campaigns`, `events`), tek bir liste-handler fabrikasıyla sunulur; süresi geçenler okuma anında sunucuda süzülür. Talepler `requests/<id>` anahtarlarında, halka açık POST hız sınırı + honeypot ile korunur. Saat hesapları Europe/Istanbul (sabit UTC+3) ile sunucuda yapılır. Panelde iki liste sekmesi ortak `list-editor.js` ile kurulur.

**Tech Stack:** Vanilla JS (müşteri tarafı yeni kod `type="module"`), Netlify Functions `.mjs`, `@netlify/blobs`, `node:test` (+ `mock.timers` ile Date).

**Spec:** `docs/superpowers/specs/2026-11-28-barlas-revizyon-design.md` — §2.3, §2.4, §2.5, §2.6, §5 (saat dilimi, halka açık uç noktalar, KVKK), §7 (veri yerleşimi, panel yapısı, sayfa sırası), §8 Aşama 2.

## Global Constraints

- Arayüz Türkçe. Saat dilimi **Europe/Istanbul** (Türkiye 2016'dan beri sabit UTC+03:00, yaz saati yok).
- Müşteri sayfasında panele giden link/ipucu yok.
- Aktif kampanya yoksa kampanya şeridi, yaklaşan etkinlik yoksa etkinlik bölümü **hiç görünmez** (başlık dahil).
- Süresi geçen kampanya/etkinlik sitede **asla** görünmez (sunucu süzer; istemci saatine güvenilmez).
- Etkinlik bitişi: bitiş saati varsa o an (bitiş ≤ başlangıç ise ertesi gün), yoksa **ertesi sabah 05:00**.
- Talep formu: türler `Düğün, Nişan, Söz, Kına, Asker eğlencesi, Doğum günü, Şirket etkinliği, Diğer`; "Diğer" seçilince serbest metin zorunlu; tarih + süre zorunlu; telefon zorunlu (cep ve sabit hat); ad ve not isteğe bağlı; KVKK onay kutusu zorunlu; veri sorumlusu adı Ayarlar'dan (varsayılan "Barlas"); metin taleplerin admin silene kadar saklandığını söyler.
- Talep durumları: **Yeni / Arandı**; silinebilir; yeni sayısı sekme rozetinde.
- Kampanya ve etkinlik değişiklikleri **öğe bazında anında** kaydedilir ("Kaydet ve Yayınla" yalnız menü/ayarlar içindir).
- Yeni npm bağımlılığı yok, build adımı yok.

## Review Focus

1. Kampanya bitişi "30 Kasım 23:59" girildiğinde sunucu UTC'de çalışırken 3 saat erken/geç kalkması. (Task 1 testi)
2. Bitiş saatsiz 23:00 etkinliği gece 01:00'de hâlâ görünmeli, 05:00'te kalkmalı. (Task 1 testi)
3. Telefon "0532 123 45 67", "+90 532 123 45 67", "5321234567", "0 (212) 555 12 34" kabul; "123", harf → Türkçe hata. (Task 3 testi)
4. Form çift dokunuşla iki kez gönderilmesin (gönderirken düğme kilitli). (Task 5 e2e)
5. Kampanya fotoğrafı yüklenirken "Kaydet"e basılırsa fotoğraf kaybolmasın (aşama 1'deki yarışın aynısı). (Task 6 e2e)

---

## Dosya yapısı

```
netlify/lib/time.mjs            (yeni) İstanbul saat yardımcıları
netlify/lib/content.mjs         (yeni) validateCampaigns / validateEvents
netlify/lib/list-handler.mjs    (yeni) kampanya/etkinlik için ortak GET/PUT handler fabrikası
netlify/lib/requests.mjs        (yeni) talep doğrulama + telefon normalizasyonu
netlify/lib/images.mjs          (değ.) imageIds genel belgeler için
netlify/lib/validate.mjs        (değ.) cafe.legalName
netlify/functions/campaigns.mjs (yeni) /api/campaigns
netlify/functions/events.mjs    (yeni) /api/events
netlify/functions/requests.mjs  (yeni) /api/requests
public/site/blocks.js           (yeni) kampanya şeridi + etkinlik listesi (module)
public/site/request-form.js     (yeni) teklif butonu + modal form (module)
public/site/dom.js              (yeni) el(), Türkçe tarih biçimleri
public/css/site.css             (değ.)
public/index.html               (değ.) module script'ler
public/admin/core.js            (değ.) trackUpload / waitUploads
public/admin/menu-state.js      (değ.) core'daki bekleme mekanizmasını kullanır
public/admin/image.js           (değ.) track'i core'dan alır
public/admin/list-editor.js     (yeni) kart listesi düzenleyici fabrikası
public/admin/campaigns-tab.js   (yeni)
public/admin/events-tab.js      (yeni)
public/admin/requests-tab.js    (yeni)
public/admin/settings-tab.js    (değ.) legalName alanı
public/admin/main.js            (değ.) yeni sekmeler
public/css/admin.css            (değ.)
tests/time.test.mjs, tests/content.test.mjs, tests/lists.test.mjs, tests/requests.test.mjs (yeni)
```

---

### Task 1: İstanbul saat yardımcıları ve kampanya/etkinlik doğrulaması

**Files:** Create `netlify/lib/time.mjs`, `netlify/lib/content.mjs`, `tests/time.test.mjs`, `tests/content.test.mjs`

**Interfaces:**
- Produces (`time.mjs`):
  - `istanbulToDate(date: 'YYYY-MM-DD', time: 'HH:MM'): Date` — `new Date(\`${date}T${time}:00+03:00\`)`; biçim geçersizse `null`.
  - `istanbulToday(now = new Date()): 'YYYY-MM-DD'` — İstanbul takvim günü.
  - `addDays(date: 'YYYY-MM-DD', n): 'YYYY-MM-DD'`.
  - `eventEndsAt(ev: {date, time, endTime}): Date` — kural Global Constraints'teki gibi.
- Produces (`content.mjs`): her ikisi hata mesajıyla `throw` eder, id'leri `/^[\w-]{1,40}$/` değilse üretir:
  - `validateCampaigns(input): Campaign[]` — giriş `{ items: [...] }`; öğe `{ id, title (≤80, zorunlu), description (≤240), image (isImageId ya da ''), endDate 'YYYY-MM-DD' (zorunlu), endTime 'HH:MM' (varsayılan '23:59'), endsAt: ISO (hesaplanan) }`. En çok 30 öğe.
  - `validateEvents(input): Event[]` — öğe `{ id, title (≤100, zorunlu), description (≤300), image, date (zorunlu), time 'HH:MM' (zorunlu), endTime ('HH:MM' | ''), endsAt: ISO (hesaplanan), startsAt: ISO }`. En çok 60 öğe. Çıktı `startsAt`'e göre sıralı.
  - Hata mesajları örn. `'3. kampanyanın başlığı boş'`, `'"Türkü gecesi" için tarih geçersiz'`.

- [ ] **Step 1: Failing testler** — `tests/time.test.mjs`:
  - `istanbulToDate('2026-11-30','23:59').toISOString() === '2026-11-30T20:59:00.000Z'`
  - `istanbulToday(new Date('2026-11-30T21:30:00Z')) === '2026-12-01'` (İstanbul'da gece 00:30)
  - `eventEndsAt({date:'2026-12-04',time:'21:00',endTime:''})` → `'2026-12-05T02:00:00.000Z'` (ertesi 05:00)
  - `eventEndsAt({date:'2026-12-04',time:'21:00',endTime:'23:30'})` → `'2026-12-04T20:30:00.000Z'`
  - `eventEndsAt({date:'2026-12-04',time:'22:00',endTime:'02:00'})` → `'2026-12-04T23:00:00.000Z'` (ertesi gün 02:00)
  - `istanbulToDate('2026-13-01','10:00') === null`, `istanbulToDate('2026-11-30','25:00') === null`
  
  `tests/content.test.mjs`:
  - `kampanya: endsAt hesaplanır, endTime varsayılanı 23:59`
  - `kampanya: başlık boş / tarih yok → hata mesajı`
  - `kampanya: geçersiz image → ''`
  - `etkinlik: startsAt'e göre sıralanır, endsAt eventEndsAt ile aynı`
  - `etkinlik: saat yok → hata`
- [ ] **Step 2:** `npm test` → FAIL (modül yok).
- [ ] **Step 3:** Uygula.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: İstanbul saat yardımcıları, kampanya/etkinlik doğrulaması`

---

### Task 2: Kampanya ve etkinlik API'leri

**Files:** Create `netlify/lib/list-handler.mjs`, `netlify/functions/campaigns.mjs`, `netlify/functions/events.mjs`, `tests/lists.test.mjs`; Modify `netlify/lib/images.mjs`

**Interfaces:**
- Consumes: Task 1 validate fonksiyonları, `store()`, `isAuthed`, `deleteOrphanImages`.
- Produces:
  - `images.mjs`: `imageIds(doc)` artık menü **veya** `{ items: [...] }` / dizi kabul eder (her öğenin `image`'ı). `deleteOrphanImages(st, prev, next)` aynı imza.
  - `listHandler({ key, validate, label })` → `(req) => Response`:
    - `GET` oturumsuz → `{ items }` yalnız `Date.parse(endsAt) > Date.now()` olanlar.
    - `GET` geçerli `Authorization` ile → `{ items }` hepsi (süresi geçenler dahil).
    - `PUT` (auth) gövde `{ items }` → validate → `st.setJSON(key, items)` → yetim görselleri sil → `{ items }` (hepsi). 401/400 Türkçe mesaj.
    - Belge yoksa `items: []`.
  - `campaigns.mjs`: `listHandler({ key: 'campaigns', validate: validateCampaigns })`, path `/api/campaigns`. `events.mjs`: key `events`, path `/api/events`.
  - Herkese açık GET yanıtına `Cache-Control: no-store` (json() zaten).

- [ ] **Step 1: Failing testler** — `tests/lists.test.mjs` (`mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T12:00:00Z') })`):
  - `kampanya: süresi geçen herkese açık GET'te yok, auth GET'te var`
  - `etkinlik: bitişsiz dünkü 23:00 etkinliği bugün 01:00'de görünür, 05:00'te görünmez` (now'ı iki kez ayarla)
  - `PUT oturumsuz → 401`
  - `PUT geçersiz (başlık boş) → 400 ve mesaj`
  - `PUT kaldırılan kampanyanın görseli silinir`
  - `belge yokken GET → items []`
- [ ] **Step 2:** FAIL. **Step 3:** Uygula. **Step 4:** PASS (tüm suite).
- [ ] **Step 5: Commit** `feat: kampanya ve etkinlik API'leri (süresi geçenler otomatik gizlenir)`

---

### Task 3: Organizasyon talepleri API'si ve KVKK işletme adı

**Files:** Create `netlify/lib/requests.mjs`, `netlify/functions/requests.mjs`, `tests/requests.test.mjs`; Modify `netlify/lib/validate.mjs`, `tests/validate.test.mjs`

**Interfaces:**
- Produces:
  - `ORG_TYPES = ['Düğün','Nişan','Söz','Kına','Asker eğlencesi','Doğum günü','Şirket etkinliği','Diğer']`
  - `normalizePhone(input): string | null` — rakamları al; `90XXXXXXXXXX` (12) → son 10; `0XXXXXXXXXX` (11) → son 10; 10 hane ve ilk hane `2|3|4|5|8` ise `'+90' + 10 hane`; aksi `null`.
  - `formatPhone('+905321234567') → '0532 123 45 67'`.
  - `validateRequest(input, now = new Date()): Request` — `{ type, typeOther, date, duration, name, phone, note }`; kurallar Global Constraints; `date` < `istanbulToday(now)` → `'Geçmiş bir tarih seçilemez'`; `consent !== true` → `'Devam etmek için bilgilendirme metnini onaylayın'`; telefon geçersiz → `'Geçerli bir telefon numarası girin'`. Sınırlar: typeOther ≤80, duration ≤60, name ≤80, note ≤500.
  - `netlify/functions/requests.mjs`, path `/api/requests`:
    - `POST` herkese açık: gövde > 10 KB → 413; `website` (honeypot) dolu → `200 {ok:true}` ama **kaydetmez**; hız sınırı: `ratelimit/<sha256(ip).slice(0,16)>` anahtarında son 10 dk'daki zaman damgaları, 5'ten fazlaysa `429 {error:'Çok fazla deneme yaptınız, birkaç dakika sonra tekrar deneyin'}`; ip = `context.ip || req.headers.get('x-nf-client-connection-ip') || 'yok'`; geçerli → `requests/<YYYYMMDDHHmmss>-<6 hex>` anahtarına `{ id, ...valid, status:'new', createdAt }`, `201 {ok:true}`.
    - `GET` (auth) → `{ items }` createdAt azalan; `newCount`.
    - `PATCH` (auth) `{ id, status: 'new'|'called' }` → güncel öğe; yoksa 404.
    - `DELETE` (auth) `?id=` → `{ ok:true }`; yoksa 404.
    - id doğrulaması `/^\d{14}-[a-f0-9]{6}$/`.
  - `validate.mjs`: `cafe.legalName` (≤120, varsayılan `''`). Site/form gösterirken `legalName || name || 'Barlas'`.

- [ ] **Step 1: Failing testler** — `tests/requests.test.mjs`:
  - `normalizePhone: kabul edilen biçimler` (Review Focus 3'teki dört örnek → `+90…`), `reddedilenler` (`'123'`, `'abc'`, `'1234567890'` ilk hane 1)
  - `formatPhone`
  - `POST geçerli → 201, kayıt status new`
  - `POST "Diğer" + boş typeOther → 400`
  - `POST consent yok → 400 mesaj`
  - `POST dünkü tarih → 400` (mock Date)
  - `POST honeypot dolu → 200 ama kayıt yok`
  - `POST aynı ip 6. kez → 429`
  - `GET oturumsuz → 401; auth → yeniden eskiye, newCount`
  - `PATCH called → newCount düşer`; `DELETE → kayıt silinir`; `PATCH geçersiz id → 404`
  
  `tests/validate.test.mjs`: `cafe.legalName korunur ve 120 karakterde kesilir`.
- [ ] **Step 2:** FAIL. **Step 3:** Uygula. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: organizasyon talepleri API'si (hız sınırı, honeypot), KVKK işletme adı`

---

### Task 4: Sitede kampanya şeridi ve etkinlik listesi

**Files:** Create `public/site/dom.js`, `public/site/blocks.js`; Modify `public/index.html`, `public/css/site.css`

**Interfaces:**
- Consumes: `GET /api/campaigns`, `GET /api/events`, `/img/<id>`, `#campaigns`, `#events`.
- Produces (`dom.js`): `el(tag, cls?, text?)`, `fmtDay('YYYY-MM-DD') → '4 Aralık Cuma'`, `fmtShort → '4 Ara'`, `weekday`.

Tasarım:
- **Kampanya şeridi** (`#campaigns`): başlık "Kampanyalar"; yatay kaydırmalı `scroll-snap` kartlar (mobilde ekranın ~%82'si genişlik, sonraki kart kenardan görünür; masaüstünde 2–3 kart). Görselli kart: üstte 16:9 görsel (yüklenene kadar opaklık 0, hata → görsel kaldırılır, kart metin kartına döner). Görselsiz kart: bronz-ahşap gradyan zemin, büyük Cinzel başlık. Altta "Son gün: 30 Kasım" (bitiş 23:59 değilse saat de).
- **Etkinlikler** (`#events`): başlık "Yaklaşan Etkinlikler"; dikey liste, en çok 6 (fazlası "Tümünü göster" ile açılır). Sol: tarih rozeti (gün numarası büyük, ay kısaltması, haftanın günü). Sağ: başlık, "21:00 – 23:30" ya da "21:00'de başlıyor", açıklama; görsel varsa sağda küçük kare.
- İki istek paralel, menüyü bekletmez; hata/boş → bölüm `hidden` kalır.

- [ ] **Step 1:** Uygula; `index.html` sonuna `<script type="module" src="/site/blocks.js"></script>`.
- [ ] **Step 2: Doğrulama** (netlify dev + Playwright, 375 ve 1280): API ile 2 aktif + 1 süresi geçmiş kampanya, 3 etkinlik (biri görselli, biri bitişsiz) koy → sitede 2 kampanya, 3 etkinlik; boş listelerle → iki bölüm de görünmez, başlık yok; konsol hatası yok. Ekran görüntülerine bak.
- [ ] **Step 3: Commit** `feat: sitede kampanya şeridi ve yaklaşan etkinlikler`

---

### Task 5: "Organizasyon için teklif al" butonu ve formu

**Files:** Create `public/site/request-form.js`; Modify `public/index.html`, `public/css/site.css`, `public/app.js` (cafe bilgisini paylaşmak için `window.dispatchEvent(new CustomEvent('barlas:cafe', { detail: cafe }))`)

**Interfaces:**
- Consumes: `POST /api/requests`, `barlas:cafe` olayı (legalName için).
- Davranış:
  - `#floating-actions` içine sabit buton: mobilde altta ortalı tam genişliğe yakın hap, masaüstünde sağ alt; metin "Organizasyon için teklif al". Ayrıca hero'da slogan altında ikincil aynı buton.
  - `<dialog>` modal (mobilde alttan açılan tam genişlik sayfa): başlık "Organizasyon Teklifi"; tür seçimi büyük seçim çipleri (radio); "Diğer" → metin alanı görünür ve odaklanır; tarih `input[type=date]` (`min` = bugün); süre metin (placeholder "ör. 4 saat ya da 20:00–00:00"); ad; telefon `type=tel inputmode=tel autocomplete=tel`; not textarea; gizli honeypot `website` (görünmez, `tabindex=-1`, `autocomplete=off`); KVKK onay kutusu + "Bilgilendirme metni" açılır (`<details>`) metin: "{legalName}, bu formda paylaştığınız ad, telefon ve organizasyon bilgilerini yalnızca teklif vermek amacıyla sizinle iletişime geçmek için işler. Bilgileriniz üçüncü kişilerle paylaşılmaz ve siz ya da işletme silene kadar saklanır. KVKK kapsamındaki haklarınız için işletmeyle iletişime geçebilirsiniz."
  - İstemci doğrulaması sunucu kurallarıyla aynı mesajlar; ilk hatalı alana odak.
  - Gönderirken düğme kilitli + "Gönderiliyor…"; başarı → form yerine "Talebiniz alındı. En kısa sürede sizi arayacağız." + Kapat; 429/400 → mesaj formda.
  - ESC ve arka plana dokunma kapatır; açıkken sayfa kaymaz.
- `ORG_TYPES` istemcide aynı sırayla tanımlı; `tests/requests.test.mjs`'e `istemci tür listesi sunucuyla aynı` testi: `public/site/request-form.js` metninde her türün `'…'` olarak geçtiğini doğrular.

- [ ] **Step 1:** Testi ekle (FAIL), uygula, `npm test` PASS.
- [ ] **Step 2: Doğrulama** (Playwright 375/1280): buton görünür; boş gönder → telefon/tarih/onay mesajları; "Diğer" boş → mesaj; geçerli gönder → başarı mesajı, `GET /api/requests` (auth) 1 kayıt; düğmeye hızlı iki tık → yine 1 kayıt; ekran görüntüleri.
- [ ] **Step 3: Commit** `feat: organizasyon teklif formu`

---

### Task 6: Panelde Kampanyalar ve Etkinlikler sekmeleri

**Files:** Create `public/admin/list-editor.js`, `public/admin/campaigns-tab.js`, `public/admin/events-tab.js`; Modify `public/admin/core.js`, `public/admin/menu-state.js`, `public/admin/image.js`, `public/admin/main.js`, `public/css/admin.css`

**Interfaces:**
- `core.js`: `trackUpload(promise): promise`, `waitUploads(): Promise<void>` (aşama 1'deki `menuState.track`/pending buraya taşınır; `menuState.save` ve liste kaydı bunu bekler; `image.js` `trackUpload` kullanır).
- `list-editor.js`: `createListTab({ id, label, endpoint, title, emptyText, newItem(): object, fields: Field[], statusOf(item, now): {text, kind:'live'|'past'} })` → `registerTab`'e verilecek sekme tanımı.
  - `Field = { key, label, type: 'text'|'textarea'|'date'|'time', required?, placeholder?, max? }`; görsel alanı her kartta `photoCell(item, onChange)` ile.
  - Sekme açıldığında `GET endpoint` (auth, hepsi). Kart listesi; en üstte "+ Yeni …" düğmesi yeni kartı **başa** ekler.
  - Her kartta: alanlar, durum etiketi (Yayında / Süresi doldu – sitede görünmüyor), "Kaydet" (yalnız kart değişince etkin), "Sil" (onaylı, anında kaydeder), ↑↓ sıra (kampanyalar için; anında kaydeder). Kaydedilmemiş yeni kart "Vazgeç" ile kaldırılır.
  - Kayıt: `waitUploads()` → sunucudaki son liste (`saved`) içinde yalnız bu kartı değiştirip `PUT { items }`; dönen liste `saved` olur; diğer kartlardaki kaydedilmemiş düzenlemeler korunur. Sunucu hatası → kartta kırmızı mesaj.
  - `isDirty()` → kaydedilmemiş kart var mı (çıkış/yenileme uyarısı).
- `campaigns-tab.js`: alanlar başlık (zorunlu), açıklama, bitiş tarihi (zorunlu, varsayılan bugün+7), bitiş saati (varsayılan 23:59). Durum: `endsAt > now`.
- `events-tab.js`: başlık, tarih, başlangıç saati (varsayılan 21:00), bitiş saati (isteğe bağlı; ipucu "Boş bırakılırsa ertesi sabah 05:00'e kadar görünür"), açıklama. Liste `startsAt`'e göre (sıra düğmesi yok). Durum: `endsAt > now` → "Yaklaşan", aksi "Geçti".
- Sekme sırası: Menü, Kampanyalar, Etkinlikler, (Talepler — Task 7), Ayarlar.

- [ ] **Step 1:** Uygula.
- [ ] **Step 2: Doğrulama** (Playwright 1280/375): kampanya ekle (görselli) → Kaydet → sitede görünür; bitişi düne çek → Kaydet → kart "Süresi doldu", sitede yok; sil → sitede yok, görseli `/img` 404. Etkinlik ekle bitişsiz → sitede; aşama 1'in yükleme yarışı testini kampanya kartına uyarla (yükleme sürerken Kaydet → yayında görsel var). Menü sekmesi davranışı bozulmadı (`admin-flow.mjs` tekrar).
- [ ] **Step 3: Commit** `feat: panelde kampanya ve etkinlik yönetimi`

---

### Task 7: Panelde Talepler sekmesi ve KVKK işletme adı alanı

**Files:** Create `public/admin/requests-tab.js`; Modify `public/admin/settings-tab.js`, `public/admin/main.js`, `public/css/admin.css`

**Interfaces:**
- Consumes: `GET/PATCH/DELETE /api/requests`, `setTabBadge`.
- Davranış:
  - Filtre: **Yeni** (varsayılan) / **Arandı** / **Tümü**, her birinde sayı.
  - Kart: tür (Diğer ise yazılan metin), organizasyon tarihi ("4 Aralık Cuma"), süre, ad, telefon büyük **Ara** düğmesi (`tel:`) + biçimli numara, not, "Geldi: 28 Kasım 14:05".
  - "Arandı olarak işaretle" ↔ "Yeniye al"; "Sil" (onaylı).
  - Sekme rozeti = yeni sayısı; panel açılınca ve her 2 dakikada bir (sekme görünürken, `document.visibilityState === 'visible'`) yenilenir.
  - Boş durum: "Henüz talep yok."
- Ayarlar: "KVKK metninde görünecek işletme adı" alanı (`legalName`, ipucu: "Boş bırakılırsa kafe adı kullanılır").

- [ ] **Step 1:** Uygula.
- [ ] **Step 2: Doğrulama** (Playwright): siteden 2 talep gönder → panel rozet 2; birini Arandı → rozet 1, filtreler doğru; sil → kalkar; Ayarlar'da işletme adını değiştir + Kaydet ve Yayınla → sitedeki form bilgilendirme metninde yeni ad.
- [ ] **Step 3: Commit** `feat: panelde organizasyon talepleri`

---

### Task 8: README ve aşama sonu kontrolü

- [ ] **Step 1:** README "Günlük kullanım"a Kampanyalar, Etkinlikler, Talepler kısa kullanımları.
- [ ] **Step 2:** `npm test`, `node scripts/contrast.mjs`, `grep -i "admin\|yönetim\|panel" public/index.html public/app.js public/site/*.js public/css/site.css` → boş; 375px sitede tüm bölümler + form ekran görüntüsü.
- [ ] **Step 3: Commit** `docs: README aşama 2`
