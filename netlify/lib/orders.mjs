// Boş masa durumu ve masadan sipariş için ortak kurallar (/api/table ve /api/orders kullanır).
import crypto from 'node:crypto';
import { tableIds, tableLabel, kurus } from '../../public/shared/tabs-logic.mjs';

export const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
export const KINDS = ['order', 'waiter', 'bill'];
const MAX_LINES = 15;
const MAX_QTY = 20;
const NOTE_MAX = 120;
const INDEX_MAX = 200;

// Panelden açılıp kapatılan özellikler; kayıt yoksa ikisi de kapalı.
export function normalizeFeatures(input) {
  const f = input && typeof input === 'object' ? input : {};
  return { freeTables: f.freeTables === true, tableOrders: f.tableOrders === true };
}

// Masa QR'ındaki gizli kod: 16 rastgele bayt, base64url (22 karakter).
export function newToken() {
  return crypto.randomBytes(16).toString('base64url');
}

// Boş masa = masa listesinde olup satırı olan açık hesabı bulunmayan masa.
export function freeCount(settings, open) {
  const ids = tableIds(settings);
  const busy = ids.filter((id) => (open?.[id]?.lines || []).length > 0).length;
  return { free: ids.length - busy, total: ids.length };
}

// Koda ait masa; masa artık yoksa (masa sayısı azaltıldıysa) null.
export function findTableByToken(tokens, settings, t) {
  if (!tokens || typeof t !== 'string' || !TOKEN_RE.test(t)) return null;
  const valid = new Set(tableIds(settings));
  for (const [table, token] of Object.entries(tokens)) {
    if (token === t && valid.has(table)) return table;
  }
  return null;
}

function menuItems(menu) {
  const map = new Map();
  for (const cat of menu?.categories || []) for (const it of cat.items || []) map.set(it.id, it);
  return map;
}

// Müşteriden gelen isteği doğrular. Ad ve fiyat yayındaki menüden alınır, istemcinin gönderdiği yok sayılır.
export function buildOrder(input, menu) {
  const body = input && typeof input === 'object' ? input : {};
  if (!KINDS.includes(body.kind)) throw new Error('Geçersiz istek');
  if (body.kind !== 'order') return { kind: body.kind, lines: [], note: '', total: 0 };

  const raw = Array.isArray(body.lines) ? body.lines : [];
  if (!raw.length) throw new Error('Siparişe en az bir ürün ekleyin');
  if (raw.length > MAX_LINES) throw new Error(`Bir siparişte en fazla ${MAX_LINES} farklı ürün olabilir`);

  const items = menuItems(menu);
  const lines = [];
  for (const l of raw) {
    const qty = l?.qty;
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new Error(`Adet 1 ile ${MAX_QTY} arasında olmalı`);
    const item = items.get(l?.itemId);
    if (!item || item.available === false) throw new Error(`"${item?.name || 'Bir ürün'}" şu an satışta değil`);
    const same = lines.find((x) => x.itemId === item.id);
    if (same) {
      same.qty += qty;
      if (same.qty > MAX_QTY) throw new Error(`Adet 1 ile ${MAX_QTY} arasında olmalı`);
    } else {
      lines.push({ itemId: item.id, name: item.name, price: Number(item.price), qty });
    }
  }
  if (lines.length > MAX_LINES) throw new Error(`Bir siparişte en fazla ${MAX_LINES} farklı ürün olabilir`);
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, NOTE_MAX) : '';
  const total = lines.reduce((s, l) => s + kurus(l.price) * l.qty, 0);
  return { kind: 'order', lines, note, total };
}

// İstanbul saatine göre YYYYMMDDHHmmss (anahtarlar zamana göre sıralansın diye).
const stamp = (ms) => new Date(ms + 3 * 60 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);

export async function loadIndex(st) {
  const ids = await st.get('orders/index', { type: 'json' });
  return Array.isArray(ids) ? ids : [];
}

export async function saveIndex(st, ids) {
  await st.setJSON('orders/index', ids.slice(-INDEX_MAX));
}

// Panel yalnızca bu sayıyı sorgular; değişince listeyi çeker.
export async function bumpRev(st) {
  const rev = ((await st.get('orders/rev', { type: 'json' })) || 0) + 1;
  await st.setJSON('orders/rev', rev);
  return rev;
}

export async function createRequest(st, { table, kind, lines, note, total }) {
  const now = Date.now();
  const record = {
    id: `${stamp(now)}-${crypto.randomBytes(3).toString('hex')}`,
    table,
    label: tableLabel(table),
    kind,
    lines,
    note,
    total,
    status: 'new',
    createdAt: new Date(now).toISOString(),
    decidedAt: null,
  };
  await st.setJSON(`orders/${record.id}`, record);
  await saveIndex(st, [...(await loadIndex(st)), record.id]);
  await bumpRev(st);
  return record;
}
