import { store } from '../lib/store.mjs';
import { json } from '../lib/auth.mjs';
import { normalizeSettings, tableLabel } from '../../public/shared/tabs-logic.mjs';
import { normalizeFeatures, freeCount, findTableByToken, buildOrder, createRequest } from '../lib/orders.mjs';

const MAX_BODY = 10_000;
const ID_RE = /^\d{14}-[a-f0-9]{6}$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 8;
const OFF = 'Bu hizmet şu an kullanılamıyor';
const BAD_CODE = 'Bu QR kodu geçersiz';

// Aynı masadan (masadaki herkes aynı kodu kullanır) 10 dakikada en fazla 8 istek.
async function rateLimited(st, table) {
  const key = `ratelimit/table/${table}`;
  const now = Date.now();
  const recent = ((await st.get(key, { type: 'json' })) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) return true;
  recent.push(now);
  await st.setJSON(key, recent);
  return false;
}

async function resolveTable(st, t) {
  const [tokens, settings] = await Promise.all([
    st.get('tables/tokens', { type: 'json' }),
    st.get('tabs/settings', { type: 'json' }),
  ]);
  return findTableByToken(tokens, normalizeSettings(settings), t);
}

// Herkese açık:
// GET  /api/table              → boş masa sayısı ({ enabled:false } kapalıyken)
// GET  /api/table?t=KOD        → QR'ın masası
// GET  /api/table?t=KOD&id=ID  → o masanın isteğinin durumu
// POST /api/table              → { t, kind: order|waiter|bill, lines?, note? }
export default async (req) => {
  const st = store();
  const features = normalizeFeatures(await st.get('features', { type: 'json' }));

  if (req.method === 'GET') {
    const params = new URL(req.url).searchParams;
    const t = params.get('t');

    if (t === null) {
      if (!features.freeTables) return json(200, { enabled: false });
      const [settings, open] = await Promise.all([
        st.get('tabs/settings', { type: 'json' }),
        st.get('tabs/open', { type: 'json' }),
      ]);
      return json(200, { enabled: true, ...freeCount(normalizeSettings(settings), open) });
    }

    if (!features.tableOrders) return json(200, { enabled: false });
    const table = await resolveTable(st, t);
    if (!table) return json(404, { error: BAD_CODE });

    const id = params.get('id');
    if (id === null) return json(200, { enabled: true, table, label: tableLabel(table) });
    const rec = ID_RE.test(id) ? await st.get(`orders/${id}`, { type: 'json' }) : null;
    if (!rec || rec.table !== table) return json(404, { error: 'İstek bulunamadı' });
    return json(200, { status: rec.status });
  }

  if (req.method === 'POST') {
    const text = await req.text();
    if (text.length > MAX_BODY) return json(413, { error: 'Gönderilen bilgi çok uzun' });
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json(400, { error: 'Geçersiz veri' });
    }
    if (!features.tableOrders) return json(403, { error: OFF });
    const table = await resolveTable(st, body?.t);
    if (!table) return json(404, { error: BAD_CODE });

    const menu = await st.get('menu', { type: 'json' });
    if (!menu) return json(409, { error: 'Menü henüz hazır değil' });
    let order;
    try {
      order = buildOrder(body, menu);
    } catch (err) {
      return json(400, { error: err.message });
    }
    if (await rateLimited(st, table)) return json(429, { error: 'Çok fazla istek gönderildi, biraz bekleyin' });

    const rec = await createRequest(st, { table, ...order });
    return json(201, { id: rec.id });
  }

  return json(405, { error: 'İzin verilmeyen yöntem' });
};

export const config = { path: '/api/table' };
