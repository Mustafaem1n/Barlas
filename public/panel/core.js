// Panelin ortak çekirdeği: DOM yardımcıları, API çağrısı, oturum, durum çubuğu, sekmeler.

export const $ = (sel, root = document) => root.querySelector(sel);

export function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c != null && c !== false) e.append(c);
  return e;
}

export function iconBtn(symbol, label, onClick, disabled = false, extra = '') {
  return el('button', {
    type: 'button',
    class: `icon-btn ${extra}`.trim(),
    text: symbol,
    title: label,
    'aria-label': label,
    disabled,
    onclick: onClick,
  });
}

export function setStatus(message, kind = '') {
  const s = $('#status');
  s.textContent = message;
  s.className = `status ${kind}`.trim();
}

// ---------- oturum ----------

const TOKEN_KEY = 'barlas_admin_token';

export const session = {
  get token() { return sessionStorage.getItem(TOKEN_KEY); },
  set(token) { sessionStorage.setItem(TOKEN_KEY, token); },
  clear() { sessionStorage.removeItem(TOKEN_KEY); },
};

let unauthorizedHandler = () => {};
export function onUnauthorized(fn) { unauthorizedHandler = fn; }

// JSON API çağrısı. opts.raw verilirse gövde ham gönderilir (fotoğraf yükleme).
export async function api(method, url, body, opts = {}) {
  const headers = {};
  const token = session.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (opts.raw) {
    payload = opts.raw;
    headers['Content-Type'] = opts.contentType || opts.raw.type || 'application/octet-stream';
  } else if (body !== undefined && body !== null) {
    payload = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await fetch(url, { method, headers, body: payload });
  } catch {
    throw new Error('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.');
  }
  const data = await res.json().catch(() => ({}));
  // Giriş denemesinin 401'i "yanlış şifre"dir; diğer her 401 oturumun düştüğü anlamına gelir.
  if (res.status === 401 && !(method === 'POST' && url === '/api/login')) {
    session.clear();
    unauthorizedHandler();
    throw new Error('unauthorized');
  }
  if (!res.ok) {
    const err = new Error(data.error || 'İşlem başarısız');
    err.status = res.status; // 4xx: kalıcı ret, 5xx: geçici hata
    throw err;
  }
  return data;
}

// ---------- süren yüklemeler ----------

const pendingUploads = new Set();

// Fotoğraf yüklemesini takip eder; kaydetmeden önce waitUploads() ile beklenir.
export function trackUpload(promise) {
  pendingUploads.add(promise);
  promise.finally(() => pendingUploads.delete(promise)).catch(() => {});
  return promise;
}

export function hasPendingUploads() {
  return pendingUploads.size > 0;
}

export async function waitUploads() {
  await Promise.allSettled([...pendingUploads]);
}

// ---------- sekmeler ----------

const tabs = new Map();
let activeId = null;

// def: { id, label, mount(container), onShow?(), isDirty?(), save?(), usesMenuSave? }
export function registerTab(def) {
  const button = el('button', {
    type: 'button',
    class: 'tab',
    role: 'tab',
    id: `tabbtn-${def.id}`,
    'aria-controls': `tab-${def.id}`,
    'aria-selected': 'false',
    onclick: () => showTab(def.id),
  }, [el('span', { text: def.label }), el('span', { class: 'tab-badge', hidden: true })]);
  const panel = el('section', { class: 'tab-panel', id: `tab-${def.id}`, role: 'tabpanel', hidden: true });
  $('#tabs').append(button);
  $('#tabPanels').append(panel);
  tabs.set(def.id, { def, button, panel });
  def.mount(panel);
}

export function showTab(id) {
  if (!tabs.has(id)) return;
  activeId = id;
  for (const [tid, t] of tabs) {
    const on = tid === id;
    t.panel.hidden = !on;
    t.button.classList.toggle('active', on);
    t.button.setAttribute('aria-selected', String(on));
  }
  window.dispatchEvent(new CustomEvent('barlas:tab', { detail: id }));
  const t = tabs.get(id);
  // "Kaydet ve Yayınla" yalnızca menü belgesini düzenleyen sekmelerde (Menü, Ayarlar) görünür.
  const saveBtn = $('#saveBtn');
  if (saveBtn) saveBtn.hidden = !t.def.usesMenuSave;
  t.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (t.def.onShow) t.def.onShow();
}

export function activeTab() {
  return activeId ? tabs.get(activeId).def : null;
}

// Sekme başlığında küçük sayı rozeti (ör. yeni talep sayısı). 0 → gizli.
export function setTabBadge(id, count) {
  const t = tabs.get(id);
  if (!t) return;
  const badge = t.button.querySelector('.tab-badge');
  badge.textContent = String(count);
  badge.hidden = !count;
}

// Sekmeyi ışıklandırır (ör. Adisyon: başka sekmedeyken açık masa varsa).
export function setTabAlert(id, on, title = '') {
  const t = tabs.get(id);
  if (!t) return;
  t.button.classList.toggle('alert', Boolean(on));
  t.button.title = on ? title : '';
}

export function anyDirty() {
  for (const { def } of tabs.values()) if (def.isDirty && def.isDirty()) return true;
  return false;
}
