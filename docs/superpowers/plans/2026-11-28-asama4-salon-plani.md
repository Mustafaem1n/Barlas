# Aşama 4 — Kuş Bakışı Salon Planı Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adisyon masalar ekranına Liste | Plan geçişi; salonun kuş bakışı planında masalara dokunarak sipariş; "Planı düzenle" ile masaları sürükleyip kapı, kasa, tuvalet, bar, sahne gibi sabit yerleri yerleştirme.

**Architecture:** Plan verisi tek belge (`floorplan` blob). Doğrulama, ilk otomatik yerleşim ve masa sayısıyla uzlaştırma saf bir ortak modülde (`public/shared/floorplan.mjs`) durur; sunucu (`/api/floorplan`) ve panel aynı modülü kullanır. Koordinatlar 0–1 arası oransal (merkez noktası), plan alanı sabit 4:3 oranında genişliğe göre ölçeklenir; sürükleme Pointer Events ile (fare + dokunmatik).

**Tech Stack:** Vanilla JS (ES modules), Netlify Functions, `@netlify/blobs`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-28-barlas-revizyon-design.md` §2.8, §7 (`floorplan`), §8 Aşama 4.

## Global Constraints

- Tek plan, yalnız **salon** masaları (`s-*`); bahçe masaları planda yok. Plan görünümünde planın altında küçük **Bahçe** şeridi (M>0 ise).
- Planda açık masalar listedeki gibi renkli + tutar; dokununca aynı masa detayı.
- Düzenle modu: masaları sürükle-bırak; sabit öğeler ekle/sürükle/sil: **Kapı, Kasa, Tuvalet, Bar, Sahne** + serbest etiketli öğe; masa şekli **kare/yuvarlak**; öğe boyutu büyüt/küçült; **Kaydet / İptal**.
- Koordinatlar oransal (0–1), ekran boyutundan bağımsız; telefonda ve PC'de aynı plan.
- Salon masa sayısı artınca yeni masalar planda değil, **"Yerleşmemiş"** şeridinde bekler (görüntülemede de dokunulabilir); azalınca fazlalar plandan düşer (açık hesaplı masa zaten azaltılamıyor).
- Plan hiç kaydedilmemişse masalar otomatik ızgaraya dizilmiş gelir (boş plan gösterilmez).
- Masa dokunma alanı ≥ 44px (telefonda boyut alt sınırı).
- Liste/Plan tercihi cihazda hatırlanır (`localStorage`).

## Review Focus

1. 375px telefonda 20 masalı plan okunur ve masalar dokunulabilir (≥44px), plan taşmaz. (Task 3 e2e)
2. Dokunmatikte sürükleme sayfayı kaydırmaz, bırakılan yer kaydedilir ve yenileyince aynı yerde. (Task 4 e2e)
3. Düzenle modunda masaya dokunmak sipariş ekranını açmaz (yanlışlıkla sipariş yok). (Task 4 e2e)
4. Masa sayısı 20→22: 21, 22 "Yerleşmemiş"te; 22→20 sonrası plan belgesinde 21/22 kalmaz. (Task 1 testi + Task 3 e2e)
5. Bozuk/eksik plan verisi (x>1, bilinmeyen tür, 500 öğe) sunucuda reddedilir/sınırlanır. (Task 2 testi)

---

### Task 1: Ortak plan modülü

**Files:** Create `public/shared/floorplan.mjs`, `tests/floorplan.test.mjs`

**Interfaces (Produces):**
- `ITEM_KINDS = { door: 'Kapı', cashier: 'Kasa', wc: 'Tuvalet', bar: 'Bar', stage: 'Sahne', custom: '' }`
- `ITEM_DEFAULTS[kind] = { w, h }` (oransal; ör. door 0.10×0.05, cashier 0.14×0.09, wc 0.12×0.10, bar 0.30×0.10, stage 0.34×0.18, custom 0.14×0.08)
- `normalizePlan(input): Plan` — `Plan = { tables: { [s-N]: { x, y, shape: 'square'|'round' } }, items: [{ id, kind, label, x, y, w, h }] }`. x,y kırpılır [0.03, 0.97]; w,h [0.04, 0.8]; bilinmeyen tür/şekil → atılır/`square`; etiket ≤ 20 karakter (custom için zorunlu, boşsa atılır; diğerlerinde varsayılan Türkçe ad); öğe en çok 40; tablo anahtarı `/^s-\d{1,3}$/`; id `/^[\w-]{1,40}$/` değilse üretilir.
- `autoLayout(salonCount): Plan['tables']` — 5 sütunlu ızgara, satır sayısına göre eşit aralık.
- `reconcile(plan, salonCount): { placed: string[], unplaced: string[], plan }` — planda olup sayı dışında kalanlar plandan çıkarılır; sayı içinde olup planda olmayanlar `unplaced` (sıralı).
- `isEmptyPlan(plan)`.

- [ ] **Step 1: Failing testler:** `normalizePlan kırpar ve sınırlar` (x 1.4→0.97, w 0.01→0.04, 500 öğe→40, bilinmeyen kind atılır, custom boş etiket atılır, s-abc atılır, varsayılan etiket "Kapı"); `autoLayout 12 masa → 12 benzersiz konum, hepsi 0–1`; `reconcile 20→22: unplaced ['s-21','s-22']`; `reconcile 22→20: plan.tables'ta s-21 yok`.
- [ ] **Step 2–4:** FAIL → uygula → PASS. **Step 5: Commit** `feat: salon planı ortak kuralları`

### Task 2: Plan API'si

**Files:** Create `netlify/functions/floorplan.mjs`, `tests/floorplan-api.test.mjs`

- `GET /api/floorplan` (auth) → `{ plan, saved: boolean }`; kayıt yoksa `{ plan: { tables: autoLayout(salon), items: [] }, saved: false }` (salon sayısı `tabs/settings`ten).
- `PUT /api/floorplan` (auth) gövde Plan → `normalizePlan` → salon sayısı dışındaki masalar atılır → kaydet → `{ plan }`. Gövde > 50 KB → 413.
- 401 oturumsuz.

- [ ] **Step 1: Failing testler:** `oturumsuz 401`; `kayıt yokken otomatik yerleşim, saved false`; `PUT kırpar ve kaydeder, GET aynı`; `PUT salon dışı masa (s-30) atılır`; `büyük gövde 413`.
- [ ] **Step 2–4.** **Step 5: Commit** `feat: salon planı API'si`

### Task 3: Plan görünümü (salt okunur) + Liste|Plan geçişi

**Files:** Create `public/admin/floorplan-view.js`; Modify `public/admin/adisyon-tab.js`, `public/css/admin.css`

- Masalar ekranının üstünde **Liste | Plan** iki parçalı düğme; seçim `localStorage['barlas_tables_view']`.
- `renderPlan(container, { plan, unplaced, open, onPick, gardenIds })`: 4:3 alan (`aspect-ratio`, `position: relative`), masalar `left/top = %`, `translate(-50%,-50%)`, boyut `max(44px, 8.5%)` kare; yuvarlak `border-radius: 50%`; açık masa bronz + tutar. Sabit öğeler soluk kutu + etiket (masaların altında). Altında **Yerleşmemiş** şeridi (varsa) ve **Bahçe** şeridi (varsa) küçük kutucuklarla.
- Plan, adisyon sekmesi açılınca `GET /api/floorplan` ile yüklenir; `barlas:tables` olayında yeniden.

- [ ] **Step 1:** Uygula. **Step 2: Doğrulama** (Playwright 375/1280): Plan'a geç → 20 masa, hepsi ≥44px ve alan içinde; masa 4'e dokun → detay; yenile → Plan tercihi korunur; bahçe 2 → Bahçe şeridi; salon 22 → Yerleşmemiş şeridinde 21, 22. **Step 3: Commit** `feat: adisyonda kuş bakışı plan görünümü`

### Task 4: Planı düzenle

**Files:** Modify `public/admin/floorplan-view.js`, `public/admin/adisyon-tab.js`, `public/css/admin.css`

- Plan görünümünde **Planı düzenle** → düzenle modu (taslak kopya): üstte araç çubuğu: `+ Kapı`, `+ Kasa`, `+ Tuvalet`, `+ Bar`, `+ Sahne`, `+ Diğer` (etiket sorulur), **Kaydet**, **İptal**.
- Sürükleme: `pointerdown` → `setPointerCapture`, `pointermove` ile oransal konum (alan sınırında kırpılır), `pointerup` bırak; düzenleme alanında `touch-action: none` (sayfa kaymaz). 4px'ten az hareket = dokunuş → seçim.
- Seçili masa: **Kare / Yuvarlak**; seçili öğe: **Büyüt / Küçült / Sil**. Yerleşmemiş masalar şeritten plana sürüklenir ya da seçip plana dokunarak yerleştirilir.
- Düzenle modunda masaya dokunmak sipariş açmaz. İptal → değişiklik atılır (onaylı, değişiklik varsa). Kaydet → `PUT`, başarıda görüntü moduna dön. Kaydedilmemiş düzenleme `isDirty`'ye katılır.

- [ ] **Step 1:** Uygula. **Step 2: Doğrulama** (Playwright, fare + `hasTouch` dokunmatik): masa 1'i sürükle → bırak → Kaydet → yenile → aynı oransal yer (±1%); Sahne ekle, büyüt, sürükle, kaydet → görüntülemede görünür; öğe sil; düzenle modunda masaya dokun → detay açılmaz; 21'i şeritten yerleştir; İptal değişiklikleri atar; dokunmatik sürüklemede `window.scrollY` değişmez. **Step 3: Commit** `feat: salon planı düzenleyici`

### Task 5: README + son kontrol

- README Adisyon bölümüne "Liste / Plan" ve "Planı düzenle" kullanımı. `npm test`, kontrast, müşteri dosyalarında panel izi yok. **Commit** `docs: README salon planı`
