import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ICON_CHOICES, autoIcon } from '../public/shared/icons.mjs';
import { validateMenu } from '../netlify/lib/validate.mjs';

const menu = (icon) => ({ cafe: {}, categories: [{ name: 'Kokteyller', icon, items: [] }] });

test('kategori simgesi: listedeki simge korunur, diğerleri boş (otomatik)', () => {
  assert.equal(validateMenu(menu('🍹')).categories[0].icon, '🍹');
  for (const bad of ['<b>', 'abc', '🦄', 42, undefined, '']) {
    assert.equal(validateMenu(menu(bad)).categories[0].icon, '', String(bad));
  }
});

test('simge listesi: 30+ benzersiz simge, otomatik kurallar listeden seçer', () => {
  assert.ok(ICON_CHOICES.length >= 30);
  assert.equal(new Set(ICON_CHOICES).size, ICON_CHOICES.length);
  assert.equal(autoIcon('Bitki Çayları'), '☕');
  assert.equal(autoIcon('Kahvaltılar'), '🍳');
  assert.equal(autoIcon('Kokteyller'), '🍽️');
  for (const n of ['Sıcak İçecekler', 'Tatlılar', 'Meşrubatlar', 'Nargile']) assert.ok(ICON_CHOICES.includes(autoIcon(n)), n);
});

test('müşteri sayfası seçili simgeyi kullanır, yoksa aynı otomatik kurala döner', () => {
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(src, /cat\.icon \|\| iconFor\(cat\.name\)/);
});

test('müşteri sayfasındaki otomatik kurallar ortak listeyle aynı', async () => {
  const { AUTO_RULES } = await import('../public/shared/icons.mjs');
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  for (const [re, icon] of AUTO_RULES) assert.ok(src.includes(`[/${re.source}/, '${icon}']`), re.source);
});
