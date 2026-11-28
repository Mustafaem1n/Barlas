import crypto from 'node:crypto';
import { isImageId } from './images.mjs';
import { ICON_CHOICES } from '../../public/shared/icons.mjs';

function str(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

// Panelden gelen menüyü doğrular ve temizler. Hata varsa açıklayıcı mesajla fırlatır.
export function validateMenu(input) {
  if (!input || typeof input !== 'object') throw new Error('Menü verisi geçersiz');
  if (!Array.isArray(input.categories)) throw new Error('Kategoriler liste olmalı');

  const c = input.cafe || {};
  const cafe = {
    name: str(c.name, 80) || 'Barlas',
    slogan: str(c.slogan, 160),
    address: str(c.address, 200),
    phone: str(c.phone, 40),
    instagram: str(c.instagram, 60).replace(/^@/, ''),
    hours: str(c.hours, 100),
    legalName: str(c.legalName, 120), // KVKK metnindeki işletme adı (boşsa kafe adı)
  };

  const ids = new Set();
  const uniqueId = (id, prefix) => {
    let out = /^[\w-]{1,40}$/.test(id || '') ? id : newId(prefix);
    while (ids.has(out)) out = newId(prefix);
    ids.add(out);
    return out;
  };

  const categories = input.categories.map((cat, ci) => {
    const name = str(cat && cat.name, 80);
    if (!name) throw new Error(`${ci + 1}. kategorinin adı boş`);
    const items = Array.isArray(cat.items) ? cat.items : [];
    return {
      id: uniqueId(cat.id, 'cat'),
      name,
      icon: ICON_CHOICES.includes(cat.icon) ? cat.icon : '', // boş = ada göre otomatik
      items: items.map((it, ii) => {
        const itemName = str(it && it.name, 100);
        if (!itemName) throw new Error(`"${name}" kategorisindeki ${ii + 1}. ürünün adı boş`);
        const price = it.price === '' || it.price == null ? NaN : Number(it.price);
        if (!Number.isFinite(price) || price < 0) throw new Error(`"${itemName}" için fiyat geçersiz`);
        return {
          id: uniqueId(it.id, 'item'),
          name: itemName,
          description: str(it.description, 300),
          price: Math.round(price * 100) / 100,
          popular: Boolean(it.popular),
          available: it.available !== false,
          image: isImageId(it.image) ? it.image : '',
        };
      }),
    };
  });

  if (JSON.stringify(categories).length > 500_000) throw new Error('Menü çok büyük');
  return { cafe, categories, updatedAt: new Date().toISOString() };
}
