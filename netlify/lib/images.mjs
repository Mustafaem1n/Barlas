// Ürün/kampanya görselleri Blobs'ta `img/<id>` anahtarında durur. id = 24 küçük hex karakter.
export function isImageId(v) {
  return typeof v === 'string' && /^[a-f0-9]{24}$/.test(v);
}

// Bir belgede kullanılan tüm görsel id'leri: menü ({categories:[{items}]}), liste ({items}) ya da dizi.
export function imageIds(doc) {
  const ids = new Set();
  const add = (item) => { if (item && isImageId(item.image)) ids.add(item.image); };
  if (!doc) return ids;
  if (Array.isArray(doc)) doc.forEach(add);
  if (Array.isArray(doc.items)) doc.items.forEach(add);
  for (const cat of doc.categories || []) (cat.items || []).forEach(add);
  return ids;
}

// Önceki belgede olup yenisinde olmayan görselleri depodan siler; silinen id'leri döner.
export async function deleteOrphanImages(st, prevMenu, nextMenu) {
  const keep = imageIds(nextMenu);
  const removed = [...imageIds(prevMenu)].filter((id) => !keep.has(id));
  await Promise.all(removed.map((id) => st.delete(`img/${id}`)));
  return removed;
}
