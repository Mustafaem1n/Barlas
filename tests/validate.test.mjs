import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMenu } from '../netlify/lib/validate.mjs';

function menuWith(overrides = {}) {
  return {
    cafe: { name: 'Barlas' },
    categories: [{
      id: 'tatli',
      name: 'Tatlılar',
      items: [{ id: 'kunefe', name: 'Künefe', description: '', price: 180, popular: false, available: true, ...overrides }],
    }],
  };
}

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

test('cafe.legalName korunur ve 120 karakterde kesilir', () => {
  const m = menuWith();
  m.cafe.legalName = ' Barlas Kafe Ltd. Şti. ';
  assert.equal(validateMenu(m).cafe.legalName, 'Barlas Kafe Ltd. Şti.');
  m.cafe.legalName = 'x'.repeat(200);
  assert.equal(validateMenu(m).cafe.legalName.length, 120);
  assert.equal(validateMenu(menuWith()).cafe.legalName, '');
});
