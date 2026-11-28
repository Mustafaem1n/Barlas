// Ürün/kampanya görselleri Blobs'ta `img/<id>` anahtarında durur. id = 24 küçük hex karakter.
export function isImageId(v) {
  return typeof v === 'string' && /^[a-f0-9]{24}$/.test(v);
}

// Menüde kullanılan tüm görsel id'leri.
export function imageIds(menu) {
  const ids = new Set();
  for (const cat of (menu && menu.categories) || []) {
    for (const item of cat.items || []) if (isImageId(item.image)) ids.add(item.image);
  }
  return ids;
}

// Önceki menüde olup yenisinde olmayan görselleri depodan siler; silinen id'leri döner.
export async function deleteOrphanImages(st, prevMenu, nextMenu) {
  const keep = imageIds(nextMenu);
  const removed = [...imageIds(prevMenu)].filter((id) => !keep.has(id));
  await Promise.all(removed.map((id) => st.delete(`img/${id}`)));
  return removed;
}
