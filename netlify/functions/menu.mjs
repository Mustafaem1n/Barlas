import { store } from '../lib/store.mjs';
import { json, isAuthed } from '../lib/auth.mjs';
import { validateMenu } from '../lib/validate.mjs';
import { deleteOrphanImages, sweepImages } from '../lib/images.mjs';

// GET  /api/menu → yayındaki menü (henüz kaydedilmemişse { menu: null }; site menu.js'i kullanır)
// PUT  /api/menu → menüyü kaydeder (giriş gerekli), anında yayına girer
export default async (req) => {
  const st = store();

  if (req.method === 'GET') {
    const menu = await st.get('menu', { type: 'json' });
    return json(200, { menu: menu || null });
  }

  if (req.method === 'PUT') {
    if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });

    let body;
    try {
      body = await req.json();
    } catch {
      return json(400, { error: 'Geçersiz veri' });
    }

    let menu;
    try {
      menu = validateMenu(body);
    } catch (err) {
      return json(400, { error: err.message });
    }

    const previous = await st.get('menu', { type: 'json' });
    if (previous) await st.setJSON('menu-yedek', previous);
    await st.setJSON('menu', menu);
    // Artık kullanılmayan fotoğrafları temizle; temizlik başarısız olsa da kayıt başarılı sayılır.
    try {
      await deleteOrphanImages(st, previous, menu);
      await sweepImages(st); // kaydedilmeden vazgeçilmiş eski fotoğraflar
    } catch { /* yut */ }
    return json(200, { menu });
  }

  return json(405, { error: 'İzin verilmeyen yöntem' });
};

export const config = { path: '/api/menu' };
