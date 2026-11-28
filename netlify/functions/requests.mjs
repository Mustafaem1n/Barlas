import crypto from 'node:crypto';
import { store } from '../lib/store.mjs';
import { json, isAuthed } from '../lib/auth.mjs';
import { validateRequest } from '../lib/requests.mjs';

const ID_RE = /^\d{14}-[a-f0-9]{6}$/;
const MAX_BODY = 10_000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;

// İstanbul saatine göre YYYYMMDDHHmmss (anahtarlar zamana göre sıralansın diye).
function stamp(now) {
  return new Date(now + 3 * 60 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);
}

async function rateLimited(st, ip) {
  const key = `ratelimit/${crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16)}`;
  const now = Date.now();
  const recent = ((await st.get(key, { type: 'json' })) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) return true;
  recent.push(now);
  await st.setJSON(key, recent);
  return false;
}

async function listAll(st) {
  const { blobs } = await st.list({ prefix: 'requests/' });
  const items = (await Promise.all(blobs.map((b) => st.get(b.key, { type: 'json' })))).filter(Boolean);
  return items.sort((a, b) => b.id.localeCompare(a.id));
}

// POST   /api/requests        → (herkese açık) sitedeki teklif formu
// GET    /api/requests        → (giriş) tüm talepler + yeni sayısı
// PATCH  /api/requests        → (giriş) { id, status: 'new'|'called' }
// DELETE /api/requests?id=…   → (giriş) talebi siler
export default async (req, context) => {
  const st = store();

  if (req.method === 'POST') {
    const text = await req.text();
    if (text.length > MAX_BODY) return json(413, { error: 'Gönderilen bilgi çok uzun' });
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json(400, { error: 'Geçersiz veri' });
    }
    // Botlar görünmez tuzak alanını doldurur: başarılı gibi yanıt ver ama kaydetme.
    // Alan adı bilerek anlamsız: tarayıcıların otomatik doldurması gerçek talebi düşürmesin.
    if (body && typeof body.hp_t7q === 'string' && body.hp_t7q.trim()) return json(200, { ok: true });

    const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'yok';
    if (await rateLimited(st, ip)) {
      return json(429, { error: 'Çok fazla deneme yaptınız, birkaç dakika sonra tekrar deneyin' });
    }

    let valid;
    try {
      valid = validateRequest(body);
    } catch (err) {
      return json(400, { error: err.message });
    }
    const id = `${stamp(Date.now())}-${crypto.randomBytes(3).toString('hex')}`;
    await st.setJSON(`requests/${id}`, { id, ...valid, status: 'new', createdAt: new Date().toISOString() });
    return json(201, { ok: true });
  }

  if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });

  if (req.method === 'GET') {
    const items = await listAll(st);
    return json(200, { items, newCount: items.filter((r) => r.status === 'new').length });
  }

  if (req.method === 'PATCH') {
    let body;
    try {
      body = await req.json();
    } catch {
      return json(400, { error: 'Geçersiz veri' });
    }
    if (!ID_RE.test(body?.id || '')) return json(404, { error: 'Talep bulunamadı' });
    if (!['new', 'called'].includes(body.status)) return json(400, { error: 'Geçersiz durum' });
    const key = `requests/${body.id}`;
    const item = await st.get(key, { type: 'json' });
    if (!item) return json(404, { error: 'Talep bulunamadı' });
    item.status = body.status;
    await st.setJSON(key, item);
    return json(200, { item });
  }

  if (req.method === 'DELETE') {
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!ID_RE.test(id)) return json(404, { error: 'Talep bulunamadı' });
    const key = `requests/${id}`;
    if (!(await st.get(key, { type: 'json' }))) return json(404, { error: 'Talep bulunamadı' });
    await st.delete(key);
    return json(200, { ok: true });
  }

  return json(405, { error: 'İzin verilmeyen yöntem' });
};

export const config = { path: '/api/requests' };
