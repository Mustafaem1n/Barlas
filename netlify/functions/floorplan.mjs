import { store } from '../lib/store.mjs';
import { json, isAuthed } from '../lib/auth.mjs';
import { normalizeSettings } from '../../public/shared/tabs-logic.mjs';
import { normalizePlan, autoLayout, reconcile } from '../../public/shared/floorplan.mjs';

const KEY = 'floorplan';
const MAX_BODY = 50_000;

// GET /api/floorplan → { plan, saved }  (kayıt yoksa masalar ızgaraya dizilmiş gelir)
// PUT /api/floorplan → planı doğrulayıp kaydeder
export default async (req) => {
  if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });
  const st = store();
  const { salon } = normalizeSettings(await st.get('tabs/settings', { type: 'json' }));

  if (req.method === 'GET') {
    const saved = await st.get(KEY, { type: 'json' });
    if (!saved) return json(200, { plan: { tables: autoLayout(salon), items: [] }, saved: false });
    // Masa sayısı sonradan azaldıysa kaldırılan masalar plandan düşer.
    return json(200, { plan: reconcile(normalizePlan(saved), salon).plan, saved: true });
  }

  if (req.method === 'PUT') {
    const text = await req.text();
    if (text.length > MAX_BODY) return json(413, { error: 'Plan çok büyük' });
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json(400, { error: 'Geçersiz veri' });
    }
    const { plan } = reconcile(normalizePlan(body), salon);
    await st.setJSON(KEY, plan);
    return json(200, { plan });
  }

  return json(405, { error: 'İzin verilmeyen yöntem' });
};

export const config = { path: '/api/floorplan' };
