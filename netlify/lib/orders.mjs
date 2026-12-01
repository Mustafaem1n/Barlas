// Boş masa durumu ve masadan sipariş için ortak kurallar (/api/table ve /api/orders kullanır).
import crypto from 'node:crypto';
import { tableIds, tableLabel, kurus } from '../../public/shared/tabs-logic.mjs';

export const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
export const KINDS = ['order', 'waiter', 'bill', 'delivery'];
const HAS_LINES = new Set(['order', 'delivery']);
const MAX_LINES = 15;
const MAX_QTY = 20;
const NOTE_MAX = 120;

// Panelden açılıp kapatılan özellikler; kayıt yoksa ikisi de kapalı.
export function normalizeFeatures(input) {
  const f = input && typeof input === 'object' ? input : {};
  return { freeTables: f.freeTables === true, tableOrders: f.tableOrders === true, delivery: f.delivery === true };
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
  if (!HAS_LINES.has(body.kind)) return { kind: body.kind, lines: [], note: '', total: 0 };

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
  return { kind: body.kind, lines, note, total };
}

const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const phoneDigits = (v) => {
  const s = typeof v === 'string' ? v.trim() : '';
  const digits = s.replace(/\D/g, '');
  return { normalized: (s.startsWith('+') ? '+' : '') + digits, ok: digits.length >= 10 && digits.length <= 13 };
};

// Paket siparişi veren müşterinin bilgileri (kurye bu bilgilerle gider, kasa bu numarayı arar).
export function normalizeCustomer(input) {
  const c = input && typeof input === 'object' ? input : {};
  const name = clean(c.name);
  if (name.length < 2 || name.length > 40) throw new Error('Adınızı yazın (2–40 harf)');
  const phone = phoneDigits(c.phone);
  if (!phone.ok) throw new Error('Geçerli bir telefon numarası yazın');
  const address = clean(c.address);
  // Serbest yazı: "Camii karşısı, mavi bina" gibi tarifler de olur.
  if (address.length < 3 || address.length > 300) throw new Error('Lütfen adres ya da bir tarif yazın');
  return { name, phone: phone.normalized, address };
}

const MAX_PEOPLE = 10;

// Ayarlar'daki "aranacak numara" kişi listesi ve bugün seçili olanın sırası (-1 = seçili yok).
export function normalizePhones(input) {
  const p = input && typeof input === 'object' ? input : {};
  // Seçim, panelin gönderdiği (boş/geçersiz satırlar dahil) sıraya göredir; satırlar atılınca yeni sıraya çevrilir.
  const people = [];
  let active = -1;
  (Array.isArray(p.people) ? p.people : []).forEach((x, i) => {
    const person = { name: clean(x?.name).slice(0, 30), phone: clean(x?.phone).slice(0, 20) };
    if (!person.name || !phoneDigits(person.phone).ok || people.length >= MAX_PEOPLE) return;
    if (i === p.active) active = people.length;
    people.push(person);
  });
  return { people, active };
}

export function activePhone(phones) {
  const p = normalizePhones(phones);
  return p.active >= 0 ? p.people[p.active] : null;
}

// İstanbul saatine göre YYYYMMDDHHmmss (anahtarlar zamana göre sıralansın diye).
const stamp = (ms) => new Date(ms + 3 * 60 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);

export const ID_RE = /^\d{14}-[a-f0-9]{6}$/;
const RECORD_KEY = /^orders\/(\d{14}-[a-f0-9]{6})$/;

// Kayıtlı tüm isteklerin kimlikleri. Ortak bir liste tutulmaz: aynı anda gelen iki istek birbirini ezemez.
export async function listIds(st) {
  const { blobs } = await st.list({ prefix: 'orders/' });
  return blobs.map((b) => RECORD_KEY.exec(b.key)?.[1]).filter(Boolean);
}

// Panel yalnızca bu değeri sorgular; değişince listeyi çeker. Sayaç değil, her yazışta benzersiz bir değer:
// aynı anda iki yazış aynı değeri üretip panelin birini kaçırmasına yol açamaz.
export async function bumpRev(st) {
  const rev = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  await st.setJSON('orders/rev', rev);
  return rev;
}

// Atomik "yoksa yaz" (Redis SET NX). Desteklemeyen depoda (Netlify Blobs) oku-yaz ile yaklaşık.
export async function setIfAbsent(st, key, value) {
  if (st.setIfAbsent) return st.setIfAbsent(key, value);
  if ((await st.get(key, { type: 'json' })) !== null) return false;
  await st.setJSON(key, value);
  return true;
}

export async function createRequest(st, { table, label, kind, lines, note, total, customer }) {
  const now = Date.now();
  const record = {
    id: `${stamp(now)}-${crypto.randomBytes(3).toString('hex')}`,
    table,
    label: label || tableLabel(table),
    kind,
    lines,
    note,
    total,
    status: 'new',
    createdAt: new Date(now).toISOString(),
    decidedAt: null,
    ...(customer ? { customer } : {}),
  };
  await st.setJSON(`orders/${record.id}`, record);
  await bumpRev(st);
  return record;
}
