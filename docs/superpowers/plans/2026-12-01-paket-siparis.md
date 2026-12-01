# Paket Sipariş Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Kapıda nakit ödemeli paket sipariş: `/paket` sayfası, panelde onay/teslim, Ayarlar'da günün numarası.

**Architecture:** Mevcut `orders/<id>` istek altyapısına yeni tür `delivery` eklenir. Herkese açık `/api/table`
paket uçlarını, girişli `/api/orders` onay/teslim/numara işlemlerini üstlenir. Yeni sunucu fonksiyonu yok.

**Tech Stack:** Düz JS (ES modülleri), node --test, Upstash Redis store soyutlaması.

**Spec:** docs/superpowers/specs/2026-12-01-paket-siparis-design.md

## Global Constraints
- api/ klasöründe dosya sayısı değişmez (12 fonksiyon).
- Özellik kapalıyken menü sitesi aynen çalışır; yalnızca paket düğmesi gizlenir.
- `features` = `{ freeTables, tableOrders, delivery }`, kayıt yoksa hepsi false.
- Paket kaydı: `table: 'paket'`, `label: 'Paket — <ad>'`, `kind: 'delivery'`, `customer: { name, phone, address }`.
- Durumlar: new → approved → delivered; ya da new → rejected.

## Review Focus
1. Aynı paket iki cihazdan "Teslim edildi" → Ödenenler'de tek kayıt (kayıt anahtarı sipariş kimliği).
2. Paket kaydı Ödenenler'de "Geri al" ile bir masaya açılamamalı (sunucu reddeder, panel düğmeyi göstermez).
3. Onaylanmış ama teslim edilmemiş paket 24 saat temizliğinde silinmemeli.
4. Masa kodu (`t`) ile paket durumunu sorgulamak / paket kimliğiyle masa durumunu sorgulamak çalışmamalı.
5. Özellik kapalıyken POST 403, hiçbir kayıt yazılmaz.

---

### Task 1: Sunucu kuralları (lib)
**Files:** Modify `netlify/lib/orders.mjs`; Test `tests/orders-lib.test.mjs`
**Produces:** `normalizeFeatures` (+delivery), `KINDS` (+delivery), `buildOrder` delivery satırları,
`normalizeCustomer(input) -> {name, phone, address}` (hata fırlatır), `normalizePhones(input) -> {people:[{name,phone}], active:number}`,
`activePhone(phones) -> {name, phone}|null`, `createRequest` `customer` ve `label` alır.
- [ ] Testler: delivery features; müşteri doğrulama sınırları; telefon listesi normalizasyonu (en çok 10, geçersiz atılır, active sınır dışı → -1).
- [ ] Uygula, `npm test` yeşil, commit.

### Task 2: Herkese açık uçlar (/api/table)
**Files:** Modify `netlify/functions/table.mjs`; Test `tests/table-api.test.mjs`
- `GET /api/table?d=1` → kapalı `{enabled:false}`; açık `{enabled:true, phone:{name,phone}|null}` (seçili yoksa menü kafe telefonu).
- `GET /api/table?d=1&id=ID` → yalnızca `kind==='delivery'` kayıt için `{status}`.
- `POST {kind:'delivery', lines, note, customer}` → 201 `{id}`; IP başına 3/10dk, genel 30/10dk → 429.
- [ ] Testler (Review Focus 4, 5 dahil), uygula, yeşil, commit.

### Task 3: Girişli işlemler (/api/orders, /api/tabs)
**Files:** Modify `netlify/functions/orders.mjs`, `netlify/functions/tabs.mjs`; Test `tests/orders-api.test.mjs`, `tests/tabs.test.mjs`
- approve(delivery) → approved, adisyona dokunmaz. reject(delivery) → rejected.
- `deliver` → yalnızca approved delivery; `tabs/paid/<gün>/<id>` yazar `{..., table:'paket', delivery:true}`, durum delivered.
- `phones` → normalizePhones, `delivery/phones` kaydı, rev artar. GET tam yanıtı `phones` içerir.
- Temizlik: approved delivery tutulur. tabs `reopen` paket kaydını 400 ile reddeder.
- [ ] Testler (Review Focus 1–3 dahil), uygula, yeşil, commit.

### Task 4: Müşteri sayfası
**Files:** Create `public/paket.html`, `public/site/delivery-link.js`; Modify `public/site/table-order.js` (mod: masa|paket), `public/index.html`, `public/css/site.css`, `vercel.json`, `netlify.toml`
- [ ] Tarayıcıda uçtan uca dene (kapalı/açık), commit.

### Task 5: Panel
**Files:** Modify `public/panel/orders-tab.js`, `public/panel/settings-tab.js`, `public/panel/paid-view.js`, `public/css/admin.css`, `README.md`
- [ ] Tarayıcıda uçtan uca dene (onay → teslim → Ödenenler), commit.

### Task 6: Son inceleme (taze gözden geçirici), düzeltmeler, push kullanıcı onayıyla.
