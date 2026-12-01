import crypto from 'node:crypto';
import { store } from '../lib/store.mjs';
import { json, isAuthed } from '../lib/auth.mjs';
import { businessDay, isDate } from '../lib/time.mjs';
import {
  addItem, changeQty, removeLine, repriceOne, moveTable, restoreLines, tableTotal,
  tableIds, tableLabel, normalizeSettings,
} from '../../public/shared/tabs-logic.mjs';

const OPEN = 'tabs/open';
const APPLIED = 'tabs/applied'; // son uygulanan işlem kimlikleri (tekrar denemede çift sayım olmasın)
const OP_ID = /^[\w-]{1,64}$/;
const APPLIED_MAX = 200;
const SETTINGS = 'tabs/settings';
const PAID_ID = /^\d{14}-[a-f0-9]{6}$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const stamp = (ms) => new Date(ms + 3 * 60 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);

async function loadSettings(st) {
  return normalizeSettings(await st.get(SETTINGS, { type: 'json' }));
}

function checkTable(settings, id) {
  if (!tableIds(settings).includes(id)) throw new HttpError(400, 'Masa bulunamadı');
}

// Yayındaki (kaydedilmiş) menüden satıştaki ürünü bulur.
async function findItem(st, itemId) {
  const menu = await st.get('menu', { type: 'json' });
  if (!menu) throw new HttpError(409, 'Adisyon için önce menüyü panelden bir kez kaydedin');
  for (const cat of menu.categories || []) {
    for (const item of cat.items || []) {
      if (item.id === itemId) {
        if (item.available === false) break;
        return { id: item.id, name: item.name, price: item.price };
      }
    }
  }
  throw new HttpError(400, 'Bu ürün şu an satışta değil');
}

function checkLine(open, table, key) {
  if (!(open[table]?.lines || []).some((l) => l.key === key)) {
    throw new HttpError(409, 'Bu satır artık yok, masa güncellendi');
  }
}

// Ödeme kaydının kimliği masadan ve açılış anından türetilir: tekrar denemede aynı kayıt üzerine yazılır.
function paidId(table, openedAt) {
  const h = crypto.createHash('sha256').update(`${table}|${openedAt}`).digest('hex').slice(0, 6);
  return `${stamp(Date.parse(openedAt) || Date.now())}-${h}`;
}

async function applyOp(st, body) {
  const settings = await loadSettings(st);
  const open = (await st.get(OPEN, { type: 'json' })) || {};
  const now = new Date();

  switch (body.op) {
    case 'add': {
      checkTable(settings, body.table);
      const item = await findItem(st, body.itemId);
      return { open: addItem(open, body.table, item, 1, now.toISOString()) };
    }
    case 'qty': {
      checkTable(settings, body.table);
      if (body.delta !== 1 && body.delta !== -1) throw new HttpError(400, 'Geçersiz adet değişikliği');
      checkLine(open, body.table, body.key);
      return { open: changeQty(open, body.table, body.key, body.delta) };
    }
    case 'price': {
      checkTable(settings, body.table);
      const { delta, count = 1 } = body;
      if (!Number.isInteger(delta) || !delta || delta % 10) throw new HttpError(400, 'Geçersiz fiyat değişikliği');
      checkLine(open, body.table, body.key);
      try {
        return { open: repriceOne(open, body.table, body.key, delta, count) };
      } catch (err) {
        throw new HttpError(400, err.message);
      }
    }
    case 'remove': {
      checkTable(settings, body.table);
      checkLine(open, body.table, body.key);
      return { open: removeLine(open, body.table, body.key) };
    }
    case 'move': {
      checkTable(settings, body.from);
      checkTable(settings, body.to);
      try {
        return { open: moveTable(open, body.from, body.to) };
      } catch (err) {
        throw new HttpError(400, err.message);
      }
    }
    case 'pay': {
      checkTable(settings, body.table);
      const table = open[body.table];
      if (!table || !table.lines.length) throw new HttpError(400, 'Bu masada sipariş yok');
      const day = businessDay(now);
      const record = {
        id: paidId(body.table, table.openedAt),
        table: body.table,
        label: tableLabel(body.table),
        openedAt: table.openedAt,
        closedAt: now.toISOString(),
        day,
        lines: table.lines,
        total: tableTotal(table),
      };
      // Önce kayıt yazılır, sonra masa boşaltılır: arada hata olsa da sipariş kaybolmaz.
      await st.setJSON(`tabs/paid/${day}/${record.id}`, record);
      const next = { ...open };
      delete next[body.table];
      return { open: next, record };
    }
    case 'reopen': {
      if (!isDate(body.day) || !PAID_ID.test(body.id || '')) throw new HttpError(404, 'Kayıt bulunamadı');
      const key = `tabs/paid/${body.day}/${body.id}`;
      const record = await st.get(key, { type: 'json' });
      if (!record) throw new HttpError(404, 'Kayıt bulunamadı');
      if (record.delivery) throw new HttpError(400, 'Paket siparişi geri alınamaz');
      const next = restoreLines(open, record.table, record.lines, record.openedAt);
      await st.setJSON(OPEN, next);
      await st.delete(key);
      return { open: next, skipWrite: true };
    }
    default:
      throw new HttpError(400, 'Bilinmeyen işlem');
  }
}

async function listPaid(st, day) {
  const { blobs } = await st.list({ prefix: `tabs/paid/${day}/` });
  const items = (await Promise.all(blobs.map((b) => st.get(b.key, { type: 'json' })))).filter(Boolean);
  items.sort((a, b) => b.closedAt.localeCompare(a.closedAt));
  return { day, items, total: items.reduce((s, r) => s + r.total, 0) };
}

async function readBody(req) {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, 'Geçersiz veri');
  }
}

// GET  /api/tabs           → açık masalar, masa ayarları, bugünün iş günü
// POST /api/tabs           → { op: add|qty|price|remove|move|pay|reopen, ... }
// GET  /api/tabs/paid      → ?day=YYYY-MM-DD (varsayılan bugünün iş günü) ödenen masalar + toplam
// PUT  /api/tabs/settings  → { salon, garden } masa sayıları
export default async (req) => {
  if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });
  const st = store();
  const path = new URL(req.url).pathname.replace(/\/+$/, '');

  try {
    if (path === '/api/tabs/paid' && req.method === 'GET') {
      const day = new URL(req.url).searchParams.get('day') || businessDay(new Date());
      if (!isDate(day)) throw new HttpError(400, 'Geçersiz tarih');
      return json(200, await listPaid(st, day));
    }

    if (path === '/api/tabs/settings' && req.method === 'PUT') {
      const settings = normalizeSettings(await readBody(req));
      const open = (await st.get(OPEN, { type: 'json' })) || {};
      const keep = new Set(tableIds(settings));
      const blocked = Object.keys(open).find((id) => !keep.has(id));
      if (blocked) throw new HttpError(409, `${tableLabel(blocked)} masasında açık hesap var, önce kapatın`);
      await st.setJSON(SETTINGS, settings);
      return json(200, { settings });
    }

    if (path === '/api/tabs' && req.method === 'GET') {
      const [open, settings] = await Promise.all([st.get(OPEN, { type: 'json' }), loadSettings(st)]);
      return json(200, { open: open || {}, settings, businessDay: businessDay(new Date()) });
    }

    if (path === '/api/tabs' && req.method === 'POST') {
      const body = (await readBody(req)) || {};
      const opId = typeof body.opId === 'string' && OP_ID.test(body.opId) ? body.opId : null;
      const applied = opId ? (await st.get(APPLIED, { type: 'json' })) || [] : [];
      if (opId && applied.includes(opId)) {
        // Bu işlem daha önce uygulandı (yanıt yolda kaybolmuş): yeniden uygulama, güncel durumu dön.
        return json(200, { open: (await st.get(OPEN, { type: 'json' })) || {}, duplicate: true });
      }
      const result = await applyOp(st, body);
      if (!result.skipWrite) await st.setJSON(OPEN, result.open);
      if (opId) await st.setJSON(APPLIED, [...applied, opId].slice(-APPLIED_MAX));
      const out = { open: result.open };
      if (result.record) out.record = result.record;
      return json(200, out);
    }

    return json(405, { error: 'İzin verilmeyen yöntem' });
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message });
    throw err;
  }
};

export const config = { path: ['/api/tabs', '/api/tabs/paid', '/api/tabs/settings'] };
