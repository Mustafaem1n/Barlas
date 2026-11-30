// Siparişler sekmesi: masa QR'larından gelen siparişler, garson çağrıları ve hesap istekleri.
// Kasadaki bilgisayarda panel açık durur; yeni istek gelince ses çalar, sekme başlığında sayı görünür.
import { api, el, setStatus, setTabBadge, showTab, session } from './core.js';

const FAST_MS = 10 * 1000; // "Masadan sipariş" açıkken
const SLOW_MS = 2 * 60 * 1000; // kapalıyken (yalnızca ayar değişikliğini ve kalan istekleri görmek için)
const TITLE = document.title;

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const clock = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
const KIND = { order: 'Sipariş', waiter: 'Garson çağırıyor', bill: 'Hesap istiyor' };

let rev = ''; // sunucudaki değişiklik işareti (boş = henüz yüklenmedi)
let items = [];
let features = { freeTables: false, tableOrders: false };
let seen = null; // ilk yüklemede görülen bekleyenler için ses çalınmaz
let listEl;
let soundEl;
let alertEl;
let timer;
let busy = false;

// ---------- ses ----------

let audio;
function ding() {
  try {
    audio = audio || new AudioContext();
    if (audio.state !== 'running') return;
    const t0 = audio.currentTime;
    for (const [i, f] of [[0, 880], [1, 1175]]) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.22 + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(t0 + i * 0.22);
      o.stop(t0 + i * 0.22 + 0.21);
    }
  } catch { /* ses yoksa yalnızca görsel uyarı */ }
}

// Tarayıcılar sesi ancak sayfaya bir kez dokunulduktan sonra açar.
function unlockSound() {
  try {
    audio = audio || new AudioContext();
    audio.resume().then(updateSoundBtn, updateSoundBtn);
  } catch { /* yok say */ }
}
function updateSoundBtn() {
  if (soundEl) soundEl.hidden = Boolean(audio && audio.state === 'running');
}
document.addEventListener('pointerdown', unlockSound, { capture: true });
document.addEventListener('keydown', unlockSound, { capture: true });

// ---------- veri ----------

const pending = () => items.filter((r) => r.status === 'new');

function updateIndicators() {
  const n = pending().length;
  setTabBadge('orders', n);
  document.title = n ? `(${n}) ${TITLE}` : TITLE;
}

function showAlert(newOnes) {
  if (!alertEl) return;
  const r = newOnes[0];
  alertEl.textContent = newOnes.length > 1
    ? `${newOnes.length} yeni masa isteği — görmek için tıklayın`
    : `${r.label}: ${r.kind === 'order' ? 'yeni sipariş' : KIND[r.kind].toLowerCase()} — görmek için tıklayın`;
  alertEl.hidden = false;
}

async function poll() {
  if (busy || !session.token || document.getElementById('editorView').hidden) return;
  busy = true;
  try {
    const data = await api('GET', `/api/orders?rev=${encodeURIComponent(rev)}`);
    if (data.rev !== rev && data.items) {
      rev = data.rev;
      items = data.items;
      const wasFast = features.tableOrders;
      features = data.features;
      const newOnes = pending().filter((r) => seen && !seen.has(r.id));
      seen = new Set(pending().map((r) => r.id));
      if (newOnes.length) {
        ding();
        showAlert(newOnes);
      }
      updateIndicators();
      render();
      if (wasFast !== features.tableOrders) schedule();
    }
  } catch (err) {
    if (err.message !== 'unauthorized') setStatus(err.message, 'error');
  } finally {
    busy = false;
  }
}

function schedule() {
  clearInterval(timer);
  timer = setInterval(poll, features.tableOrders ? FAST_MS : SLOW_MS);
}

async function act(r, action, btn) {
  btn.disabled = true;
  try {
    const data = await api('POST', '/api/orders', { action, id: r.id });
    for (const x of items) if (x.id === r.id) Object.assign(x, data.item);
    seen?.delete(r.id);
    if (action === 'approve') {
      window.dispatchEvent(new Event('barlas:tabs-changed'));
      setStatus(`${r.label} hesabına eklendi ✓`, 'ok');
    }
    updateIndicators();
    render();
    if (!pending().length && alertEl) alertEl.hidden = true;
  } catch (err) {
    if (err.message === 'unauthorized') return;
    setStatus(err.message, 'error');
    btn.disabled = false;
    rev = ''; // başka yerde işlenmiş olabilir: listeyi tazele
    poll();
  }
}

// ---------- görünüm ----------

function card(r) {
  const isNew = r.status === 'new';
  const btn = (text, cls, action) => {
    const b = el('button', { type: 'button', class: `btn ${cls}`.trim(), text });
    b.onclick = () => act(r, action, b);
    return b;
  };
  const statusText = { new: 'Bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi', done: 'Tamam' }[r.status];
  return el('article', { class: `panel od od-${r.kind}${isNew ? ' new' : ' handled'}` }, [
    el('div', { class: 'od-head' }, [
      el('h3', { class: 'od-table', text: r.label }),
      el('span', { class: 'od-kind', text: KIND[r.kind] }),
      el('span', { class: 'od-time', text: clock.format(new Date(r.createdAt)) }),
      el('span', { class: `lc-status ${isNew ? 'new' : 'past'}`, text: statusText }),
    ]),
    r.lines.length ? el('ul', { class: 'od-lines' }, r.lines.map((l) => el('li', {}, [
      el('span', { text: `${l.qty} × ${l.name}` }),
      el('span', { text: money.format(l.price * l.qty) }),
    ]))) : null,
    r.lines.length ? el('p', { class: 'od-total', text: `Toplam: ${money.format(r.total / 100)}` }) : null,
    r.note ? el('p', { class: 'rq-note', text: `Not: ${r.note}` }) : null,
    isNew ? el('div', { class: 'od-actions' }, r.kind === 'order'
      ? [btn('Onayla — hesaba ekle', 'primary', 'approve'), btn('Reddet', 'ghost danger', 'reject')]
      : [btn('Tamam, ilgilenildi', 'primary', 'done')]) : null,
  ]);
}

function render() {
  if (!listEl) return;
  const open = pending();
  const handled = items.filter((r) => r.status !== 'new');
  const nodes = [];
  if (!features.tableOrders) {
    nodes.push(el('p', { class: 'od-off', text: '"Masadan sipariş" şu an kapalı. Açmak için Ayarlar → Masa Özellikleri.' }));
  }
  nodes.push(el('h2', { class: 'od-section', text: `Bekleyenler (${open.length})` }));
  nodes.push(...(open.length ? open.map(card) : [el('p', { class: 'lc-empty', text: 'Bekleyen istek yok.' })]));
  if (handled.length) {
    nodes.push(el('h2', { class: 'od-section', text: 'Son 24 saat' }));
    nodes.push(...handled.map(card));
  }
  listEl.replaceChildren(...nodes);
}

export const ordersTab = {
  id: 'orders',
  label: 'Siparişler',
  mount(container) {
    soundEl = el('button', {
      type: 'button',
      class: 'btn od-sound',
      text: '🔔 Sesli uyarıyı aç',
      onclick: () => { unlockSound(); setTimeout(ding, 150); },
    });
    listEl = el('div', { class: 'od-list' });
    container.append(
      el('p', { class: 'hint', text: 'Masa QR\'larından gelen siparişler ve çağrılar. Onaylanan sipariş o masanın adisyonuna eklenir.' }),
      soundEl,
      listEl,
    );
    alertEl = el('button', { type: 'button', class: 'od-alert', hidden: true, onclick: () => { alertEl.hidden = true; showTab('orders'); } });
    document.body.append(alertEl);
    window.addEventListener('barlas:features', (e) => {
      features = e.detail;
      render();
      schedule();
    });
    updateSoundBtn();
    render();
  },
  onShow() {
    if (alertEl) alertEl.hidden = true;
    updateSoundBtn();
    poll();
  },
};

// Girişten sonra bir kez başlatılır; panel açık olduğu sürece çalışır.
export function startOrderPolling() {
  poll();
  schedule();
}
