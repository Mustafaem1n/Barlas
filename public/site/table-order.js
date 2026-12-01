// İki sayfa tek kod: masaya özel sipariş (/masa?t=KOD, kod yalnızca o masanın QR'ında) ve
// paket sipariş (/paket, kapıda nakit ödeme). Özellik panelden kapalıysa sayfa yalnızca bilgi gösterir;
// sunucu da istek kabul etmez.
import { el } from './dom.js';

const DELIVERY = document.body.dataset.mode === 'delivery';
const t = DELIVERY ? '' : new URLSearchParams(location.search).get('t') || '';
// Paket müşterisi sekmeyi kapatıp dönebilir: sepet ve gönderilenler telefonda kalsın.
const storage = DELIVERY ? localStorage : sessionStorage;
const CART_KEY = DELIVERY ? 'barlas_cart_paket' : `barlas_cart_${t}`;
const SENT_KEY = DELIVERY ? 'barlas_sent_paket' : `barlas_sent_${t}`;
const CUSTOMER_KEY = 'barlas_customer';
const POLL_MS = 5000;
const POLL_FOR_MS = (DELIVERY ? 90 : 15) * 60 * 1000;
const MAX_QTY = 20;

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const $ = (id) => document.getElementById(id);
const main = $('toMain');

let items = new Map(); // itemId → ürün
let cart = load(CART_KEY, {}); // itemId → adet
let sent = load(SENT_KEY, []); // [{ id, text, status, at }]
const qtyEls = new Map();

function load(key, fallback) {
  try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function persist() {
  storage.setItem(CART_KEY, JSON.stringify(cart));
  storage.setItem(SENT_KEY, JSON.stringify(sent));
}

const CUSTOMER_FIELDS = [['name', 'toName'], ['phone', 'toPhone'], ['address', 'toAddress']];
function fillCustomer() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(CUSTOMER_KEY)) || {}; } catch { /* yok */ }
  for (const [key, id] of CUSTOMER_FIELDS) if (!$(id).value) $(id).value = saved[key] || '';
}
function readCustomer() {
  const c = {};
  for (const [key, id] of CUSTOMER_FIELDS) c[key] = $(id).value.trim();
  return c;
}

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Bağlantı hatası, tekrar deneyin');
    err.status = res.status;
    throw err;
  }
  return data;
}

function notice(title, text) {
  $('toBar').hidden = true;
  const back = el('a', 'btn', 'Menüye göz at');
  back.href = '/';
  main.replaceChildren(el('section', 'to-notice', null));
  main.firstChild.append(el('h2', null, title), el('p', null, text), back);
}

// ---------- sepet ----------

function cartLines() {
  return Object.entries(cart)
    .filter(([id, q]) => items.has(id) && q > 0)
    .map(([id, qty]) => ({ item: items.get(id), qty }));
}

function setQty(id, qty) {
  qty = Math.max(0, Math.min(MAX_QTY, qty));
  if (qty) cart[id] = qty; else delete cart[id];
  persist();
  const q = qtyEls.get(id);
  if (q) {
    q.value.textContent = String(qty);
    q.row.classList.toggle('in-cart', qty > 0);
    q.minus.disabled = qty === 0;
    q.plus.disabled = qty >= MAX_QTY;
  }
  updateBar();
}

function updateBar() {
  const lines = cartLines();
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  $('toBar').hidden = count === 0;
  $('toCartBtn').textContent = `${count} ürün · ${money.format(total)} — Siparişi gözden geçir`;
}

function openCart() {
  const lines = cartLines();
  $('toCartLines').replaceChildren(...lines.map(({ item, qty }) => {
    const li = el('li', null);
    li.append(el('span', null, `${qty} × ${item.name}`), el('span', null, money.format(item.price * qty)));
    return li;
  }));
  $('toCartTotal').textContent = `Toplam: ${money.format(lines.reduce((s, l) => s + l.item.price * l.qty, 0))}`;
  $('toError').textContent = '';
  if (DELIVERY) fillCustomer();
  $('toCart').showModal();
}

async function sendOrder() {
  const btn = $('toSend');
  btn.disabled = true;
  $('toError').textContent = '';
  const lines = cartLines();
  const body = { note: $('toNote').value, lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty })) };
  if (DELIVERY) {
    const customer = readCustomer();
    const missing = CUSTOMER_FIELDS.find(([key]) => !customer[key]);
    if (missing) {
      btn.disabled = false;
      $(missing[1]).focus();
      $('toError').textContent = 'Lütfen adınızı, telefonunuzu ve adresinizi (ya da bir tarif) yazın';
      return;
    }
    Object.assign(body, { kind: 'delivery', customer });
  } else {
    Object.assign(body, { t, kind: 'order' });
  }
  try {
    const { id } = await request('POST', '/api/table', body);
    if (DELIVERY) localStorage.setItem(CUSTOMER_KEY, JSON.stringify(readCustomer()));
    sent.unshift({ id, text: lines.map((l) => `${l.qty} × ${l.item.name}`).join(', '), status: 'new', at: Date.now() });
    for (const id2 of Object.keys(cart)) setQty(id2, 0);
    $('toNote').value = '';
    persist();
    $('toCart').close();
    renderSent();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    $('toError').textContent = err.message;
    if (err.status === 403 || err.status === 404) setTimeout(start, 1500);
  } finally {
    btn.disabled = false;
  }
}

// ---------- garson / hesap ----------

async function call(kind, label, btn) {
  if (!confirm(`${label}?`)) return;
  btn.disabled = true;
  try {
    const { id } = await request('POST', '/api/table', { t, kind });
    sent.unshift({ id, text: label, status: 'new', at: Date.now(), call: true });
    persist();
    renderSent();
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
}

// ---------- gönderilenlerin durumu ----------

const STATUS = {
  order: { new: 'Siparişiniz alındı, onay bekleniyor…', approved: 'Onaylandı ✓ Hazırlanıyor', rejected: 'Sipariş onaylanmadı, garsona danışın' },
  call: { new: 'Garsona iletildi…', done: 'Garson geliyor ✓' },
  delivery: {
    new: 'Siparişiniz alındı, onay bekleniyor…',
    approved: 'Onaylandı ✓ Hazırlanıyor — ödeme kapıda nakit',
    rejected: 'Sipariş onaylanmadı, lütfen bizi arayın',
    delivered: 'Teslim edildi ✓ Afiyet olsun',
    cancelled: 'Sipariş iptal edildi, lütfen bizi arayın',
  },
};
const statusText = (s) => (s.call ? STATUS.call : DELIVERY ? STATUS.delivery : STATUS.order)[s.status] || '';

function renderSent() {
  const box = $('toSent');
  if (!box) return;
  const recent = sent.filter((s) => Date.now() - s.at < 2 * 60 * 60 * 1000).slice(0, 5);
  box.hidden = !recent.length;
  box.replaceChildren(...recent.map((s) => {
    const row = el('div', `to-sent-item ${s.status}`);
    row.append(el('strong', null, s.text), el('span', null, statusText(s)));
    return row;
  }));
}

// Durum sorma aralığı zamanla seyrelir (veritabanı kotasını korumak için): ilk dakika 5 sn, 5. dakikaya kadar 15 sn,
// sonra 30 sn; paket yolda beklerken 15. dakikadan sonra dakikada bir.
const gap = (age) => (age < 60_000 ? 5_000 : age < 300_000 ? 15_000 : age < 900_000 ? 30_000 : 60_000);
// Paket onaylandıktan sonra da "teslim edildi"ye kadar sorulur.
const waitingFor = (s) => s.status === 'new' || (DELIVERY && s.status === 'approved');
const statusUrl = (id) => (DELIVERY
  ? `/api/table?d=1&id=${encodeURIComponent(id)}`
  : `/api/table?t=${encodeURIComponent(t)}&id=${encodeURIComponent(id)}`);

async function pollSent() {
  const now = Date.now();
  const waiting = sent.filter((s) => waitingFor(s) && now - s.at < POLL_FOR_MS && now - (s.checked || 0) >= gap(now - s.at) - 500);
  for (const s of waiting) {
    s.checked = now;
    try {
      const { status } = await request('GET', statusUrl(s.id));
      if (typeof status === 'string') s.status = status;
    } catch { /* sonraki turda tekrar */ }
  }
  if (waiting.length) { persist(); renderSent(); }
}

// ---------- sayfa ----------

// Paket sayfasının başı: günün numarası (dokununca arar) ve ödeme bilgisi.
function deliveryTop(phone) {
  const box = el('section', 'to-phone');
  if (phone) {
    const a = el('a', 'btn primary', `📞 Telefonla sipariş: ${phone.phone}`);
    a.href = `tel:${phone.phone.replace(/[^\d+]/g, '')}`;
    box.append(a);
  }
  box.append(el('p', 'to-pay', 'Ödeme kapıda nakit alınır. Menüden seçip adresinizi yazarak da sipariş verebilirsiniz.'));
  return box;
}

function tableCalls() {
  const calls = el('section', 'to-calls');
  const waiter = el('button', 'btn', '🙋 Garson çağır');
  waiter.type = 'button';
  waiter.onclick = () => call('waiter', 'Garson çağır', waiter);
  const bill = el('button', 'btn', '🧾 Hesap istiyorum');
  bill.type = 'button';
  bill.onclick = () => call('bill', 'Hesap istiyorum', bill);
  calls.append(waiter, bill);
  return calls;
}

function render(label, menu, phone) {
  $('toTable').textContent = label;
  document.title = DELIVERY ? 'Paket Sipariş — Barlas' : `${label} — Barlas`;
  const calls = DELIVERY ? deliveryTop(phone) : tableCalls();

  const sentBox = el('section', 'to-sent');
  sentBox.id = 'toSent';
  sentBox.setAttribute('role', 'status');

  const list = el('div', 'to-menu');
  items = new Map();
  qtyEls.clear();
  for (const cat of menu.categories || []) {
    if (!(cat.items || []).length) continue;
    const sec = el('section', 'to-cat');
    sec.append(el('h2', 'to-cat-title', cat.name));
    for (const it of cat.items) {
      const sold = it.available === false;
      if (!sold) items.set(it.id, it);
      const row = el('div', `to-item${sold ? ' sold-out' : ''}`);
      const info = el('div', 'to-item-info');
      info.append(el('span', 'to-item-name', it.name));
      if (it.description) info.append(el('span', 'to-item-desc', it.description));
      info.append(el('span', 'to-item-price', sold ? 'Tükendi' : money.format(it.price)));
      row.append(info);
      if (!sold) {
        const ctrl = el('div', 'to-qty');
        const minus = el('button', null, '−');
        const value = el('span', null, '0');
        const plus = el('button', null, '+');
        minus.type = plus.type = 'button';
        minus.setAttribute('aria-label', `${it.name} azalt`);
        plus.setAttribute('aria-label', `${it.name} ekle`);
        minus.onclick = () => setQty(it.id, (cart[it.id] || 0) - 1);
        plus.onclick = () => setQty(it.id, (cart[it.id] || 0) + 1);
        ctrl.append(minus, value, plus);
        row.append(ctrl);
        qtyEls.set(it.id, { row, value, minus, plus });
      }
      sec.append(row);
    }
    list.append(sec);
  }

  main.replaceChildren(calls, sentBox, list);
  for (const id of Object.keys(cart)) setQty(id, items.has(id) ? cart[id] : 0);
  for (const id of items.keys()) if (!cart[id]) setQty(id, 0);
  renderSent();
  updateBar();
}

async function startDelivery() {
  try {
    const info = await request('GET', '/api/table?d=1');
    if (!info.enabled) return notice('Paket servis şu an kapalı', 'Menümüze göz atabilir, kafemize bekleriz.');
    const { menu } = await request('GET', '/api/menu');
    if (!menu) return notice('Menü hazırlanıyor', 'Lütfen biraz sonra tekrar deneyin.');
    render(menu.cafe?.name || 'Barlas', menu, info.phone);
  } catch {
    notice('Bağlantı kurulamadı', 'İnternet bağlantınızı kontrol edip sayfayı yenileyin.');
  }
}

async function start() {
  if (DELIVERY) return startDelivery();
  if (!t) return notice('QR kodu okunamadı', 'Lütfen masanızdaki QR kodu yeniden okutun ya da garsona danışın.');
  try {
    const info = await request('GET', `/api/table?t=${encodeURIComponent(t)}`);
    if (!info.enabled) return notice('Bu hizmet şu an kullanılamıyor', 'Siparişinizi garsona verebilirsiniz. Menümüze göz atabilirsiniz.');
    const { menu } = await request('GET', '/api/menu');
    if (!menu) return notice('Menü hazırlanıyor', 'Lütfen siparişinizi garsona verin.');
    render(info.label, menu);
  } catch (err) {
    if (err.status === 404) return notice('Bu QR kodu geçersiz', 'Lütfen garsona danışın.');
    notice('Bağlantı kurulamadı', 'İnternet bağlantınızı kontrol edip sayfayı yenileyin.');
  }
}

$('toCartBtn').onclick = openCart;
$('toCartClose').onclick = () => $('toCart').close();
$('toSend').onclick = sendOrder;
// Müşteri yazmaya başlayınca eski uyarı kalkar.
$('toCart').addEventListener('input', () => { $('toError').textContent = ''; });
setInterval(() => { if (document.visibilityState === 'visible') pollSent(); }, POLL_MS);
start();
