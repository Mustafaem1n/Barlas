import { store } from '../lib/store.mjs';
import { json, isAuthed } from '../lib/auth.mjs';
import { addItem, normalizeSettings, tableIds, tableLabel } from '../../public/shared/tabs-logic.mjs';
import { businessDay } from '../lib/time.mjs';
import {
  normalizeFeatures, newToken, listIds, bumpRev, setIfAbsent, ID_RE, normalizePhones,
} from '../lib/orders.mjs';

const KEEP_MS = 24 * 60 * 60 * 1000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const getRev = async (st) => String((await st.get('orders/rev', { type: 'json' })) ?? '0');
const getSettings = async (st) => normalizeSettings(await st.get('tabs/settings', { type: 'json' }));

// Hâlâ iş bekleyen kayıt: onay bekleyen her istek ve yolda olan (onaylanmış, teslim edilmemiş) paket.
const isOpen = (r) => r.status === 'new' || (r.kind === 'delivery' && r.status === 'approved');

// Bekleyenler + son 24 saat; daha eski ve işlenmiş istekler silinir.
async function listItems(st) {
  const ids = await listIds(st);
  const records = await Promise.all(ids.map((id) => st.get(`orders/${id}`, { type: 'json' })));
  const now = Date.now();
  const keep = [];
  const drop = [];
  records.forEach((r, i) => {
    if (r && (isOpen(r) || now - Date.parse(r.createdAt) < KEEP_MS)) keep.push(r);
    else drop.push(ids[i]);
  });
  if (drop.length) {
    await Promise.all(drop.flatMap((id) => [
      st.delete(`orders/${id}`), st.delete(`orderclaim/${id}`), st.delete(`orderdeliver/${id}`),
    ]));
  }
  return keep.sort((a, b) => (a.status === 'new') - (b.status === 'new') || a.id.localeCompare(b.id)).reverse();
}

async function loadAny(st, id) {
  const rec = ID_RE.test(id || '') ? await st.get(`orders/${id}`, { type: 'json' }) : null;
  if (!rec) throw new HttpError(404, 'İstek bulunamadı');
  return rec;
}

async function loadRecord(st, id) {
  const rec = await loadAny(st, id);
  if (rec.status !== 'new') throw new HttpError(409, 'Bu istek zaten işlendi');
  return rec;
}

const HAS_LINES = new Set(['order', 'delivery']);

// Teslim edilen paket günün Ödenenler listesine yazılır. Anahtar sipariş kimliği: tekrar yazılsa da tek kayıt.
async function writeDeliveryPaid(st, rec) {
  const now = new Date();
  const day = businessDay(now);
  await st.setJSON(`tabs/paid/${day}/${rec.id}`, {
    id: rec.id,
    table: 'paket',
    label: rec.label,
    delivery: true,
    openedAt: rec.createdAt,
    closedAt: now.toISOString(),
    day,
    lines: rec.lines.map((l) => ({ itemId: l.itemId, name: l.name, price: l.price, qty: l.qty })),
    total: rec.total,
  });
}

// Yoldaki paketin sonu: "Teslim edildi" (Ödenenler'e yazılır) ya da "İptal" (gelmedi/vazgeçti, yazılmaz).
// İkisinden yalnızca biri, bir kez işlenir. Önceki deneme yarıda kaldıysa sahiplenen karar tamamlanır;
// teslim kaydının anahtarı sipariş kimliği olduğundan tekrar yazılsa da ikinci kayıt oluşmaz.
async function finishDelivery(st, id, action) {
  const rec = await loadAny(st, id);
  if (rec.kind !== 'delivery') throw new HttpError(400, 'Bu bir paket siparişi değil');
  if (rec.status === 'new') throw new HttpError(409, 'Önce siparişi onaylayın');
  if (rec.status !== 'approved') throw new HttpError(409, 'Bu istek zaten işlendi');
  if (!(await setIfAbsent(st, `orderdeliver/${rec.id}`, action))) {
    const prior = await st.get(`orderdeliver/${rec.id}`, { type: 'json' });
    const current = await st.get(`orders/${rec.id}`, { type: 'json' });
    if (current?.status === 'approved') {
      if (prior === 'deliver') await writeDeliveryPaid(st, current);
      if (prior === 'deliver' || prior === 'cancel') await decide(st, current, prior === 'deliver' ? 'delivered' : 'cancelled');
    }
    throw new HttpError(409, 'Bu istek zaten işlendi');
  }
  if (action === 'deliver') await writeDeliveryPaid(st, rec);
  return { item: await decide(st, rec, action === 'deliver' ? 'delivered' : 'cancelled') };
}

const STATUS_OF = { approve: 'approved', reject: 'rejected', done: 'done' };

// Bir isteği yalnızca tek bir karar sahiplenebilir (iki cihazdan aynı anda onay → biri 409).
// Önceki deneme sahiplenip yarıda kaldıysa (adisyona eklendi ama durum yazılamadı) durumu tamamlar ve 409 döner:
// tekrar denemede ürün ikinci kez eklenmez.
async function claim(st, rec, action) {
  if (await setIfAbsent(st, `orderclaim/${rec.id}`, action)) return;
  const prior = await st.get(`orderclaim/${rec.id}`, { type: 'json' });
  const current = await st.get(`orders/${rec.id}`, { type: 'json' });
  if (current && current.status === 'new' && STATUS_OF[prior]) await decide(st, current, STATUS_OF[prior]);
  throw new HttpError(409, 'Bu istek zaten işlendi');
}

async function decide(st, rec, status) {
  const item = { ...rec, status, decidedAt: new Date().toISOString() };
  await st.setJSON(`orders/${rec.id}`, item);
  await bumpRev(st);
  return item;
}

async function tokensFor(st, settings) {
  const tokens = (await st.get('tables/tokens', { type: 'json' })) || {};
  let changed = false;
  for (const id of tableIds(settings)) {
    if (!tokens[id]) {
      tokens[id] = newToken();
      changed = true;
    }
  }
  if (changed) await st.setJSON('tables/tokens', tokens);
  return tokens;
}

async function act(st, body) {
  switch (body.action) {
    case 'approve': {
      const rec = await loadRecord(st, body.id);
      if (rec.kind === 'delivery') {
        await claim(st, rec, 'approve');
        return { item: await decide(st, rec, 'approved') }; // paket adisyona girmez; teslimde Ödenenler'e yazılır
      }
      if (rec.kind !== 'order') throw new HttpError(400, 'Bu bir sipariş değil');
      if (!tableIds(await getSettings(st)).includes(rec.table)) {
        throw new HttpError(409, `${rec.label} artık yok, siparişi reddedin`);
      }
      await claim(st, rec, 'approve');
      const now = new Date().toISOString();
      let open = (await st.get('tabs/open', { type: 'json' })) || {};
      for (const l of rec.lines) open = addItem(open, rec.table, { id: l.itemId, name: l.name, price: l.price }, l.qty, now);
      await st.setJSON('tabs/open', open);
      return { item: await decide(st, rec, 'approved'), open };
    }
    case 'reject': {
      const rec = await loadRecord(st, body.id);
      if (!HAS_LINES.has(rec.kind)) throw new HttpError(400, 'Bu bir sipariş değil');
      await claim(st, rec, 'reject');
      return { item: await decide(st, rec, 'rejected') };
    }
    case 'done': {
      const rec = await loadRecord(st, body.id);
      if (HAS_LINES.has(rec.kind)) throw new HttpError(400, 'Siparişi onaylayın ya da reddedin');
      await claim(st, rec, 'done');
      return { item: await decide(st, rec, 'done') };
    }
    case 'deliver':
    case 'cancel':
      return finishDelivery(st, body.id, body.action);
    case 'phones': {
      const phones = normalizePhones(body);
      await st.setJSON('delivery/phones', phones);
      await bumpRev(st); // diğer açık paneller de görsün
      return { phones };
    }
    case 'features': {
      const features = normalizeFeatures(body);
      await st.setJSON('features', features);
      await bumpRev(st); // açık paneller yeni ayarı da görsün
      return { features };
    }
    case 'tokens': {
      const settings = await getSettings(st);
      const tokens = await tokensFor(st, settings);
      const out = {};
      for (const id of tableIds(settings)) out[id] = { token: tokens[id], label: tableLabel(id) };
      return { tokens: out };
    }
    case 'renew': {
      const settings = await getSettings(st);
      if (!tableIds(settings).includes(body.table)) throw new HttpError(400, 'Masa bulunamadı');
      const tokens = await tokensFor(st, settings);
      tokens[body.table] = newToken();
      await st.setJSON('tables/tokens', tokens);
      return { table: body.table, token: tokens[body.table], label: tableLabel(body.table) };
    }
    default:
      throw new HttpError(400, 'Bilinmeyen işlem');
  }
}

// Girişli:
// GET  /api/orders?rev=N → { rev } ya da (rev değiştiyse) { rev, items, features }
// POST /api/orders       → { action: approve|reject|done|deliver|cancel|phones|features|tokens|renew, ... }
export default async (req) => {
  if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });
  const st = store();

  try {
    if (req.method === 'GET') {
      const rev = await getRev(st);
      const known = new URL(req.url).searchParams.get('rev');
      if (known === rev) return json(200, { rev });
      const [items, features, phones] = await Promise.all([
        listItems(st), st.get('features', { type: 'json' }), st.get('delivery/phones', { type: 'json' }),
      ]);
      return json(200, { rev, items, features: normalizeFeatures(features), phones: normalizePhones(phones) });
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = await req.json();
      } catch {
        throw new HttpError(400, 'Geçersiz veri');
      }
      return json(200, await act(st, body || {}));
    }

    return json(405, { error: 'İzin verilmeyen yöntem' });
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message });
    throw err;
  }
};

export const config = { path: '/api/orders' };
