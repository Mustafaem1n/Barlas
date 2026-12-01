import crypto from 'node:crypto';
import { store } from '../lib/store.mjs';
import { json } from '../lib/auth.mjs';
import { normalizeSettings, tableLabel } from '../../public/shared/tabs-logic.mjs';
import {
  normalizeFeatures, freeCount, findTableByToken, buildOrder, createRequest, normalizeCustomer, activePhone,
} from '../lib/orders.mjs';

const MAX_BODY = 10_000;
const ID_RE = /^\d{14}-[a-f0-9]{6}$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 8;
const DELIVERY_PER_IP = 3;
const DELIVERY_TOTAL = 30;
const OFF = 'Bu hizmet şu an kullanılamıyor';
const DELIVERY_OFF = 'Paket servis şu an kapalı';
const BAD_CODE = 'Bu QR kodu geçersiz';

// Son 10 dakikadaki istek zamanları; sınır doluysa true (bu istek sayılmaz).
async function overLimit(st, key, max) {
  const now = Date.now();
  const recent = ((await st.get(key, { type: 'json' })) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= max) return true;
  recent.push(now);
  await st.setJSON(key, recent);
  return false;
}

// Aynı masadan (masadaki herkes aynı kodu kullanır) 10 dakikada en fazla 8 istek.
const rateLimited = (st, table) => overLimit(st, `ratelimit/table/${table}`, RATE_MAX);

// Paket: aynı bağlantıdan 10 dakikada 3, herkesten toplam 30 sipariş (sahte sipariş yağmuruna karşı).
async function deliveryLimited(st, ip) {
  const hash = crypto.createHash('sha256').update(ip || 'yok').digest('hex').slice(0, 16);
  if (await overLimit(st, `ratelimit/delivery/${hash}`, DELIVERY_PER_IP)) return true;
  return overLimit(st, 'ratelimit/delivery/all', DELIVERY_TOTAL);
}

// Paket sayfasında gösterilecek numara: Ayarlar'da bugün seçilen kişi, yoksa menüdeki kafe telefonu.
async function todaysPhone(st) {
  const picked = activePhone(await st.get('delivery/phones', { type: 'json' }));
  if (picked) return picked;
  const cafePhone = (await st.get('menu', { type: 'json' }))?.cafe?.phone;
  return typeof cafePhone === 'string' && cafePhone.trim() ? { name: '', phone: cafePhone.trim() } : null;
}

async function deliveryGet(st, features, params) {
  const id = params.get('id');
  if (id === null) {
    if (!features.delivery) return json(200, { enabled: false });
    return json(200, { enabled: true, phone: await todaysPhone(st) });
  }
  // Gönderilmiş siparişin durumu, özellik sonradan kapatılsa da görünür (müşteri yolda bekliyor olabilir).
  const rec = ID_RE.test(id) ? await st.get(`orders/${id}`, { type: 'json' }) : null;
  if (!rec || rec.kind !== 'delivery') return json(404, { error: 'Sipariş bulunamadı' });
  return json(200, { status: rec.status });
}

async function deliveryPost(st, features, body, ip) {
  if (!features.delivery) return json(403, { error: DELIVERY_OFF });
  const menu = await st.get('menu', { type: 'json' });
  if (!menu) return json(409, { error: 'Menü henüz hazır değil' });
  let order;
  let customer;
  try {
    order = buildOrder(body, menu);
    customer = normalizeCustomer(body.customer);
  } catch (err) {
    return json(400, { error: err.message });
  }
  if (await deliveryLimited(st, ip)) return json(429, { error: 'Çok fazla sipariş gönderildi, lütfen bizi arayın' });
  const rec = await createRequest(st, { table: 'paket', label: `Paket — ${customer.name}`, ...order, customer });
  return json(201, { id: rec.id });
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
// GET  /api/table?d=1          → paket servis açık mı + bugünün numarası
// GET  /api/table?d=1&id=ID    → paket siparişinin durumu
// POST /api/table              → { kind: 'delivery', lines, note?, customer: { name, phone, address } }
export default async (req, context) => {
  const st = store();
  const features = normalizeFeatures(await st.get('features', { type: 'json' }));

  if (req.method === 'GET') {
    const params = new URL(req.url).searchParams;
    const t = params.get('t');
    if (params.get('d') === '1') return deliveryGet(st, features, params);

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
    if (body?.kind === 'delivery') {
      return deliveryPost(st, features, body, context?.ip || req.headers.get('x-nf-client-connection-ip') || '');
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
