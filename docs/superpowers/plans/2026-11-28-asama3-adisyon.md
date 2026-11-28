# Aşama 3 — Adisyon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Panelde salon + bahçe masalarına arama kutulu sipariş girişi, anlık tutar, masayı kapat/ödendi, ödenenler (05:00 iş günü) ve geri al, masa taşı/birleştir.

**Architecture:** Adisyon kuralları (satır birleştirme, adet, taşıma, toplam, masa kimlikleri) tek bir saf ES modülünde (`public/shared/tabs-logic.mjs`) durur; hem sunucu fonksiyonu hem panel aynı modülü kullanır. Sunucu yetkili kaynaktır: her işlem `POST /api/tabs` ile gider, sunucu **yayındaki menüden** fiyatı alıp uygular ve güncel durumu döner. Panel işlemleri sıraya koyup tek tek gönderir (Blobs'ta koşullu yazma yok → eşzamanlı oku-değiştir-yaz kaybını sıralama önler); başarısız/oturumu düşen işlem kuyrukta bekler, kaybolmaz.

**Tech Stack:** Vanilla JS (ES modules), Netlify Functions `.mjs`, `@netlify/blobs` 8.2 (koşullu yazma yok), `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-28-barlas-revizyon-design.md` §2.7, §5 (kuruş, saat dilimi), §7 (veri yerleşimi `tabs/open`, `tabs/paid/<iş-günü>/<id>`; Adisyon varsayılan sekme), §8 Aşama 3.

## Global Constraints

- Masa kimlikleri `s-<n>` (Salon n, 1..N) ve `b-<n>` (Bahçe n, 1..M); etiket "Masa 4" / "Bahçe 2". Varsayılan N=20, M=0; sınır 0..200.
- Yalnızca yayındaki menünün `available !== false` ürünleri eklenebilir; fiyat eklendiği anda kopyalanır.
- Satır anahtarı = ürün id + fiyat (kuruş): aynı ürün aynı fiyatla → adet artar; fiyat değişmişse ayrı satır.
- Tüm tutarlar **kuruş tamsayı** ile hesaplanır, TL gösterimde `tr-TR` para biçimi.
- İş günü: `businessDay(now) = istanbulToday(now - 5 saat)`; 05:00'ten önce kapanan masa önceki güne yazılır.
- Ödenen kayıt: `{ id, table, label, openedAt, closedAt, day, lines, total }`; `tabs/paid/<day>/<id>`.
- Geri al: kayıt silinir, satırlar masaya geri eklenir (masa doluysa birleştirilir).
- Taşı/birleştir: kaynak masanın tüm satırları hedefe; hedef doluysa birleştirilir; `openedAt` erken olan korunur.
- Masa sayısı azaltılırken kalkacak masalardan birinde açık hesap varsa reddedilir (Türkçe mesaj, hangi masa).
- İşlemler anında kaydedilir; hata → açık mesaj + "Tekrar dene"; oturum düşerse yeniden girişten sonra kuyruk kaldığı yerden devam eder.
- Telefonda rahat: dokunma alanları ≥ 44px.

## Review Focus

1. Hızlı art arda dokunuş (ör. 5 kez "Çay") → 5 adet; hiçbiri kaybolmaz. (Task 3 e2e)
2. 00:30'da kapanan masa önceki iş gününün toplamına yazılır; 05:00'te kapanan yeni güne. (Task 1/2 testi)
3. 0,1 + 0,2 gibi kuruşlu fiyatlarda toplam kayan nokta hatası vermez (ör. 3 × 33,33 = 99,99). (Task 1 testi)
4. Menüde fiyat değişip kaydedildikten sonra açık masanın tutarı değişmez; yeni eklenen ayrı satır olur. (Task 2 testi)
5. Bağlantı kopukken eklenen ürün sessizce kaybolmaz: hata görünür, "Tekrar dene" ile gider. (Task 3 e2e)

---

## Dosya yapısı

```
public/shared/tabs-logic.mjs   (yeni) saf kurallar — sunucu + panel
netlify/lib/time.mjs           (değ.) businessDay
netlify/functions/tabs.mjs     (yeni) /api/tabs, /api/tabs/paid, /api/tabs/settings
public/admin/search.js         (yeni) Türkçe/aksan duyarsız arama normalizasyonu
public/admin/tabs-queue.js     (yeni) sıralı işlem kuyruğu (hata/oturum dayanıklı)
public/admin/adisyon-tab.js    (yeni) masalar, masa detayı, ürün seçici, kapat/öde, taşı
public/admin/paid-view.js      (yeni) ödenenler, gün seçici, geri al
public/admin/settings-tab.js   (değ.) masa sayıları bölümü
public/admin/main.js, core.js  (değ.) Adisyon ilk ve varsayılan sekme; yeniden giriş olayı
public/css/admin.css           (değ.)
tests/tabs-logic.test.mjs, tests/tabs.test.mjs (yeni)
```

---

### Task 1: Ortak adisyon kuralları + iş günü

**Files:** Create `public/shared/tabs-logic.mjs`, `tests/tabs-logic.test.mjs`; Modify `netlify/lib/time.mjs`, `tests/time.test.mjs`

**Interfaces (Produces):**
- `kurus(price: number): number` → `Math.round(price * 100)`
- `tableIds({ salon, garden }): string[]` → `['s-1'..'s-N','b-1'..'b-M']`
- `tableLabel(id): string` → `'Masa 4'` / `'Bahçe 2'`
- `lineKey(itemId, priceKurus): string` → `` `${itemId}@${priceKurus}` ``
- `addItem(open, tableId, item: {id,name,price}, qty=1, now: string ISO): open` — yeni nesne döner (girişi değiştirmez); masa yoksa `{ openedAt: now, lines: [] }` açar; satır `{ key, itemId, name, price, qty }`.
- `changeQty(open, tableId, key, delta): open` — adet ≤ 0 → satır silinir; masada satır kalmazsa masa kapanır (kayıt yok).
- `removeLine(open, tableId, key): open`
- `mergeLines(a: Line[], b: Line[]): Line[]` — aynı key → adet toplanır, sıra korunur.
- `moveTable(open, from, to): open` — `from` yoksa hata `'Taşınacak masada sipariş yok'`; `from === to` hata; hedef doluysa `mergeLines`, `openedAt` erken olan.
- `tableTotal(table): number` (kuruş) — `Σ kurus(price) * qty`.
- `restoreLines(open, tableId, lines, openedAt): open` — geri al için (doluysa birleştir).
- `normalizeSettings(input): { salon, garden }` — tamsayı 0..200, varsayılan 20/0.
- `time.mjs`: `businessDay(now: Date): 'YYYY-MM-DD'`.

- [ ] **Step 1: Failing testler** — `tests/tabs-logic.test.mjs`:
  - `tableIds ve tableLabel` (`{salon:2,garden:1}` → `['s-1','s-2','b-1']`, etiketler)
  - `addItem: yeni masa açar, aynı ürün aynı fiyat → adet artar, girdi değişmez`
  - `addItem: fiyat değişince ayrı satır`
  - `changeQty: 0'a inince satır, son satırda masa kalkar`
  - `moveTable: boşa taşı; doluya birleştir (aynı key adet toplanır), openedAt erken olan`
  - `moveTable: kaynak boş/aynı masa → hata`
  - `tableTotal kuruş: 3 × 33.33 = 9999; 0.1 + 0.2 → 30`
  - `restoreLines doluya birleştirir`
  - `normalizeSettings sınırlar` (−1→0, 500→200, '7'→7, eksik→20/0)
  
  `tests/time.test.mjs`: `businessDay: İstanbul 00:30 önceki gün, 05:00 aynı gün` (`2026-12-04T21:30Z` → `'2026-12-04'`; `2026-12-05T02:00Z` → `'2026-12-05'`; `2026-12-05T01:59Z` → `'2026-12-04'`).
- [ ] **Step 2:** FAIL. **Step 3:** Uygula. **Step 4:** PASS. **Step 5: Commit** `feat: ortak adisyon kuralları ve iş günü`

---

### Task 2: Adisyon API'si

**Files:** Create `netlify/functions/tabs.mjs`, `tests/tabs.test.mjs`

**Interfaces:**
- Consumes: Task 1, `store()`, `isAuthed`, `businessDay`.
- Hepsi oturum gerektirir (401). `config.path = ['/api/tabs', '/api/tabs/paid', '/api/tabs/settings']`.
- Depo: `tabs/open` → `{ [tableId]: { openedAt, lines } }`; `tabs/settings` → `{ salon, garden }`; `tabs/paid/<day>/<YYYYMMDDHHmmss>-<6hex>`.
- `GET /api/tabs` → `{ open, settings, businessDay }`.
- `POST /api/tabs` gövde `{ op, ... }` → `200 { open }` (veya `pay` için `{ open, record }`):
  - `add { table, itemId }` — yayındaki menüde (`menu` anahtarı) ürün aranır; menü hiç kaydedilmemişse `409 'Adisyon için önce menüyü panelden bir kez kaydedin'`; ürün yok/satışta değil → `400 'Bu ürün şu an satışta değil'`.
  - `qty { table, key, delta }` (delta ∈ {−1, 1}), `remove { table, key }`
  - `move { from, to }`
  - `pay { table }` → masada sipariş yoksa 400; kayıt oluşturur (`day = businessDay(now)`, `total` kuruş), açık masadan siler.
  - `reopen { day, id }` → kayıt yoksa 404; `restoreLines` ile masaya geri koyar, kaydı siler.
  - Geçersiz masa (ayarlardaki listede değil) → `400 'Masa bulunamadı'`; bilinmeyen op → 400.
- `GET /api/tabs/paid?day=YYYY-MM-DD` (varsayılan bugünün iş günü) → `{ day, items (closedAt azalan), total }`.
- `PUT /api/tabs/settings { salon, garden }` → kalkacak masalardan biri açıksa `409 '<etiket> masasında açık hesap var, önce kapatın'`; aksi `{ settings }`.

- [ ] **Step 1: Failing testler** — `tests/tabs.test.mjs` (fake store + mock Date, `at()` setup'tan önce):
  - `oturumsuz → 401`
  - `menü kaydedilmemişken add → 409`
  - `add yayındaki fiyatı kopyalar; menü fiyatı değişince açık satır aynı, yeni ekleme ayrı satır`
  - `satışta olmayan ürün → 400`
  - `geçersiz masa → 400` (`s-21` varsayılan 20 masada)
  - `pay: 00:30 İstanbul'da kapanan masa önceki iş gününe; paid GET toplamı kuruş`
  - `pay boş masa → 400`
  - `reopen: kayıt silinir, masa satırlarla geri açılır; dolu masaya birleşir`
  - `move: dolu hedefe birleştirir`
  - `settings: azaltma açık masayı silecekse 409 mesajında etiket; değilse kaydeder; GET settings döner`
- [ ] **Step 2:** FAIL. **Step 3:** Uygula. **Step 4:** PASS. **Step 5: Commit** `feat: adisyon API'si (iş günü, ödenenler, geri al, taşı)`

---

### Task 3: Panelde Adisyon — masalar, masa detayı, arama kutulu ürün seçici, işlem kuyruğu

**Files:** Create `public/admin/search.js`, `public/admin/tabs-queue.js`, `public/admin/adisyon-tab.js`; Modify `public/admin/main.js`, `public/admin/core.js`, `public/css/admin.css`

**Interfaces:**
- `search.js`: `fold(s): string` — `tr-TR` küçük harf, `ç→c ğ→g ı→i ö→o ş→s ü→u`, NFD işaretleri silinir, boşluk sadeleşir. `matches(query, text): boolean` — sorgunun her kelimesi metinde geçer.
- `tabs-queue.js`: `createQueue({ send(op): Promise<state>, onState(state), onError(message|null), onPause() })` → `{ push(op), retry(), resume(), pending(): number }`. Sırayla gönderir; ağ/sunucu hatasında durur, `onError(mesaj)`; `'unauthorized'` hatasında durur (`onPause`), `resume()` ile kaldığı işlemden devam eder. Başarılı her yanıtta `onState`.
- `core.js`: başarılı girişten sonra `window.dispatchEvent(new Event('barlas:login'))` (main.js `enter()` içinde); Adisyon kuyruğu bunu dinleyip `resume()` çağırır.
- Sekme sırası: **Adisyon** (varsayılan, ilk), Menü, Kampanyalar, Etkinlikler, Talepler, Ayarlar.
- Görünümler (tek sekme içinde):
  - **Masalar:** "Salon" ve (M>0 ise) "Bahçe" başlıkları altında kare kutucuk ızgarası (telefonda 4 sütun, geniş ekranda 8–10). Boş: numara. Açık: bronz zemin, numara + tutar. Üstte "Ödenenler" düğmesi (Task 4) ve açık masa sayısı + açık hesapların toplamı.
  - **Masa detayı:** "← Masalar" geri düğmesi, başlık (etiket), açılış saati, satırlar (`2 × Çay  60 ₺` + −/+ ve ✕), büyük toplam. Altında ürün seçici: arama kutusu (detay açılınca masaüstünde otomatik odak; telefonda klavye açılmasın diye odak yok), sonuç yoksa "Ürün bulunamadı"; arama boşken kategori başlıklarıyla tüm satıştaki ürünler; her ürün dokunulabilir satır (ad + fiyat + bu masadaki adet rozeti). Ekleyince kısa "Çay eklendi" bildirimi; arama kutusu temizlenmez (aynı ürünü art arda eklemek kolay olsun), yanında ✕ ile temizlenir.
  - Geniş ekranda (≥ 900px) satırlar solda, seçici sağda; telefonda alt alta.
- Panel ürünleri `GET /api/menu` (yayındaki menü) ile alır; menü kaydedilince yeniden yükler (`menuState.onChange`).
- Hata bandı: kırmızı "Kaydedilemedi: <mesaj>" + **Tekrar dene**; bekleyen işlem sayısı görünür. Sayfadan çıkarken bekleyen işlem varsa uyarı (`isDirty`).
- Ekran durumu kuyruk boşken sunucudan gelen durumdur; kuyrukta işlem varken iyimser olarak Task 1 fonksiyonlarıyla yerelde uygulanır (anında görünsün), sunucu yanıtı gelince sunucu durumu esas alınır.

- [ ] **Step 1:** Uygula.
- [ ] **Step 2: Doğrulama** (Playwright 375/1280, `netlify dev`):
  - Adisyon varsayılan sekme; 20 salon kutucuğu.
  - Masa 4 → "kunefe" yaz → Künefe görünür (menüde varsa; yoksa "cay" → Çay); 5 hızlı dokunuş → satır `5 ×`, sunucuda adet 5.
  - −/+ ve ✕ çalışır; son satır silinince masa boş.
  - Ağ kesik (`page.route` ile `/api/tabs` POST abort) → ekle → hata bandı + Tekrar dene; ağ açılınca Tekrar dene → sunucuda ürün var.
  - Oturum düşür (sessionStorage token'ı boz) → ekle → giriş ekranı → giriş → işlem tamamlanmış.
- [ ] **Step 3: Commit** `feat: panelde adisyon (masalar, arama kutulu sipariş girişi)`

---

### Task 4: Masayı kapat/ödendi, Ödenenler ve geri al, taşı/birleştir

**Files:** Create `public/admin/paid-view.js`; Modify `public/admin/adisyon-tab.js`, `public/css/admin.css`

**Interfaces:**
- Masa detayında **Masayı kapat** → tam ekran onay: etiket, satır özeti, **çok büyük toplam**, **Ödendi** (birincil) ve Vazgeç. Ödendi → `pay` → masalar görünümüne dön, "Masa 4 kapatıldı · 520 ₺" bildirimi.
- **Taşı / birleştir** → masa seçme penceresi (aynı ızgara, kaynak masa devre dışı, dolu masalarda tutar görünür) → dolu hedefte "Masa 7 dolu, siparişler birleştirilsin mi?" onayı → `move` → hedef masanın detayı açılır.
- **Ödenenler** görünümü: gün seçici (`input[type=date]`, varsayılan iş günü, "Bugün" kısayolu), günün toplamı büyük, kayıt sayısı; kartlar: etiket, "21:05 – 23:40", satır özeti, toplam, **Geri al** (onaylı: "Masa 4 yeniden açılsın mı?"). Geri al → masalar görünümüne dön, masa açık.
- `paid-view.js`: `renderPaidView(container, { day, onBack, onReopen })`.

- [ ] **Step 1:** Uygula.
- [ ] **Step 2: Doğrulama** (Playwright 375/1280): Masa 4'e 2 ürün → kapat → büyük toplam doğru → Ödendi → masa boş, Ödenenler'de kayıt ve gün toplamı; Geri al → Masa 4 aynı satırlarla açık; Masa 4 → taşı → Masa 7 (boş) → Masa 7 açık, 4 boş; Masa 2'ye ürün, Masa 7'yi Masa 2'ye taşı → birleşik satırlar; ekran görüntüleri.
- [ ] **Step 3: Commit** `feat: masayı kapat, ödenenler, geri al, taşı/birleştir`

---

### Task 5: Ayarlar'da masa sayıları + README

**Files:** Modify `public/admin/settings-tab.js`, `public/css/admin.css`, `README.md`

- Ayarlar'da ayrı panel "Masalar": Salon masa sayısı, Bahçe masa sayısı (number, 0–200) + kendi **Kaydet** düğmesi (menü yayınından bağımsız, `PUT /api/tabs/settings`); 409 mesajı panelde kırmızı. Kayıttan sonra Adisyon ızgarası güncellenir (`window.dispatchEvent(new Event('barlas:tables'))`).
- README "Günlük kullanım"a Adisyon bölümü (masaya ürün ekleme, arama, kapat/ödendi, ödenenler, geri al, taşı; gün 05:00'te döner; masa sayıları Ayarlar'da).

- [ ] **Step 1:** Uygula.
- [ ] **Step 2: Doğrulama:** Bahçe 3 yap → Adisyon'da Bahçe 1–3; Bahçe 2'ye ürün → Bahçe'yi 1'e indir → 409 mesajı "Bahçe 2 masasında açık hesap var…"; `npm test`; `grep` müşteri dosyalarında panel izi yok.
- [ ] **Step 3: Commit** `feat: masa sayıları ayarı; README adisyon`
