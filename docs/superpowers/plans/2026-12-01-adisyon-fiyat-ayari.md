# Adisyon Fiyat Ayarı Implementation Plan

**Goal:** Adisyon satırında tek adedin fiyatını 10 ₺ adımlarla artırıp azaltmak.
**Spec:** docs/superpowers/specs/2026-12-01-adisyon-fiyat-ayari-design.md

## Global Constraints
- api/ dosya sayısı değişmez. Adım tam ±10 ₺; fiyat 0–100000.

### Task 1: Kurallar (`public/shared/tabs-logic.mjs`, `tests/tabs-logic.test.mjs`)
- `addItem` satıra `base` yazar; `mergeLines` ilk satırın `base`'ini korur.
- `repriceOne(open, tableId, key, delta) -> open` — bir adedi `price+delta` fiyatlı satıra taşır; satır yok/fiyat <0 veya >100000 → Error.
- `lineName(line) -> string` — `Waffle (+30)`.
- Testler: tek adet bölünür; qty 1 satır yerinde değişir; base'e dönünce normal satırla birleşir; 0 altı hata; eski satır (base yok).

### Task 2: Sunucu (`netlify/functions/tabs.mjs`, `tests/tabs.test.mjs`)
- op `price` {table, key, delta ∈ {10,-10}} → checkTable, checkLine, repriceOne; hata → 400.
- Testler: geçerli ayar toplamı değiştirir; delta 5 → 400; 0 altı → 400.

### Task 3: Panel (`public/panel/adisyon-tab.js`, `paid-view.js`, `admin.css`)
- Satırda "−10 ₺ / +10 ₺" düğmeleri, display() yerel uygular, adlar `lineName` ile. Tarayıcıda dene, commit.
