import { store } from '../lib/store.mjs';
import { json, isAuthed } from '../lib/auth.mjs';
import { addItem, normalizeSettings, tableIds, tableLabel } from '../../public/shared/tabs-logic.mjs';
import { normalizeFeatures, newToken, loadIndex, saveIndex, bumpRev } from '../lib/orders.mjs';

const ID_RE = /^\d{14}-[a-f0-9]{6}$/;
const KEEP_MS = 24 * 60 * 60 * 1000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const getRev = async (st) => (await st.get('orders/rev', { type: 'json' })) || 0;
const getSettings = async (st) => normalizeSettings(await st.get('tabs/settings', { type: 'json' }));

// Bekleyenler + son 24 saat; daha eski ve işlenmiş istekler silinir.
async function listItems(st) {
  const ids = await loadIndex(st);
  const records = await Promise.all(ids.map((id) => st.get(`orders/${id}`, { type: 'json' })));
  const now = Date.now();
  const keep = [];
  const drop = [];
  records.forEach((r, i) => {
    if (r && (r.status === 'new' || now - Date.parse(r.createdAt) < KEEP_MS)) keep.push(r);
    else drop.push(ids[i]);
  });
  if (drop.length) {
    await Promise.all(drop.map((id) => st.delete(`orders/${id}`)));
    await saveIndex(st, keep.map((r) => r.id));
  }
  return keep.sort((a, b) => (a.status === 'new') - (b.status === 'new') || a.id.localeCompare(b.id)).reverse();
}

async function loadRecord(st, id) {
  const rec = ID_RE.test(id || '') ? await st.get(`orders/${id}`, { type: 'json' }) : null;
  if (!rec) throw new HttpError(404, 'İstek bulunamadı');
  if (rec.status !== 'new') throw new HttpError(409, 'Bu istek zaten işlendi');
  return rec;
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
      if (rec.kind !== 'order') throw new HttpError(400, 'Bu bir sipariş değil');
      if (!tableIds(await getSettings(st)).includes(rec.table)) {
        throw new HttpError(409, `${rec.label} artık yok, siparişi reddedin`);
      }
      const now = new Date().toISOString();
      let open = (await st.get('tabs/open', { type: 'json' })) || {};
      for (const l of rec.lines) open = addItem(open, rec.table, { id: l.itemId, name: l.name, price: l.price }, l.qty, now);
      await st.setJSON('tabs/open', open);
      return { item: await decide(st, rec, 'approved'), open };
    }
    case 'reject': {
      const rec = await loadRecord(st, body.id);
      if (rec.kind !== 'order') throw new HttpError(400, 'Bu bir sipariş değil');
      return { item: await decide(st, rec, 'rejected') };
    }
    case 'done': {
      const rec = await loadRecord(st, body.id);
      if (rec.kind === 'order') throw new HttpError(400, 'Siparişi onaylayın ya da reddedin');
      return { item: await decide(st, rec, 'done') };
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
// POST /api/orders       → { action: approve|reject|done|features|tokens|renew, ... }
export default async (req) => {
  if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });
  const st = store();

  try {
    if (req.method === 'GET') {
      const rev = await getRev(st);
      const known = Number(new URL(req.url).searchParams.get('rev'));
      if (known === rev) return json(200, { rev });
      const [items, features] = await Promise.all([listItems(st), st.get('features', { type: 'json' })]);
      return json(200, { rev, items, features: normalizeFeatures(features) });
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
