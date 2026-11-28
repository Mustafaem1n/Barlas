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

const SWEEP_AGE_MS = 24 * 60 * 60 * 1000;
const DOCS = ['menu', 'menu-yedek', 'campaigns', 'events'];

// Yüklenip hiçbir yerde kullanılmayan (kaydedilmeden vazgeçilmiş) fotoğrafları siler.
// Yeni yüklenenler 24 saat korunur: o an düzenlenip henüz kaydedilmemiş olabilirler.
export async function sweepImages(st, now = Date.now()) {
  const docs = await Promise.all(DOCS.map((k) => st.get(k, { type: 'json' })));
  const used = new Set();
  for (const d of docs) for (const id of imageIds(d)) used.add(id);
  const { blobs } = await st.list({ prefix: 'img/' });
  const removed = [];
  for (const { key } of blobs) {
    const id = key.slice(4);
    if (used.has(id)) continue;
    const meta = await st.getMetadata(key);
    const at = Date.parse(meta?.metadata?.uploadedAt || '');
    if (Number.isFinite(at) && now - at < SWEEP_AGE_MS) continue;
    await st.delete(key);
    removed.push(id);
  }
  return removed;
}
