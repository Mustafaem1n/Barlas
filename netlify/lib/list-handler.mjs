import { store } from './store.mjs';
import { json, isAuthed } from './auth.mjs';
import { deleteOrphanImages, sweepImages } from './images.mjs';

// Kampanya/etkinlik gibi süreli listeler için ortak uç nokta.
//   GET  → herkese: yalnız süresi geçmemişler; giriş yapmış panele: hepsi
//   PUT  → (giriş gerekli) tüm listeyi doğrulayıp kaydeder
export function listHandler({ key, validate }) {
  return async (req) => {
    const st = store();

    if (req.method === 'GET') {
      const items = (await st.get(key, { type: 'json' })) || [];
      if (isAuthed(req)) return json(200, { items });
      const now = Date.now();
      return json(200, { items: items.filter((it) => Date.parse(it.endsAt) > now) });
    }

    if (req.method === 'PUT') {
      if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });
      let body;
      try {
        body = await req.json();
      } catch {
        return json(400, { error: 'Geçersiz veri' });
      }
      let items;
      try {
        items = validate(body);
      } catch (err) {
        return json(400, { error: err.message });
      }
      const previous = await st.get(key, { type: 'json' });
      await st.setJSON(key, items);
      try {
        await deleteOrphanImages(st, previous, items);
        await sweepImages(st); // kaydedilmeden vazgeçilmiş eski fotoğraflar
      } catch { /* temizlik başarısız olsa da kayıt geçerli */ }
      return json(200, { items });
    }

    return json(405, { error: 'İzin verilmeyen yöntem' });
  };
}
