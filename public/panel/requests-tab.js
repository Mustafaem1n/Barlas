// Talepler sekmesi: sitedeki "Organizasyon için teklif al" formundan gelenler.
import { api, el, setStatus, setTabBadge, session } from './core.js';
import { fmtDay } from './dates.js';

const REFRESH_MS = 2 * 60 * 1000;
const FILTERS = [
  ['new', 'Yeni'],
  ['called', 'Arandı'],
  ['all', 'Tümü'],
];

let items = [];
let filter = 'new';
let loaded = false;
let listEl;
let filtersEl;
// Her değişiklikte artar; liste yüklenirken değişiklik yapıldıysa geç gelen eski liste atılır.
let version = 0;

const received = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});

function formatPhone(p) {
  const d = String(p || '').replace(/^\+90/, '');
  return /^\d{10}$/.test(d) ? `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : String(p || '');
}

async function load() {
  const started = version;
  try {
    const data = await api('GET', '/api/requests');
    if (started !== version) return load(); // arada işaretleme/silme oldu: güncel listeyi yeniden al
    items = data.items || [];
    loaded = true;
    setTabBadge('requests', data.newCount || 0);
    render();
  } catch (err) {
    if (err.message !== 'unauthorized') setStatus(err.message, 'error');
  }
}

async function setStatusOf(item, status) {
  version++;
  try {
    await api('PATCH', '/api/requests', { id: item.id, status });
    // Kart eski bir listeden çizilmiş olabilir: güncel listedeki kaydı kimliğiyle güncelle.
    for (const r of items) if (r.id === item.id) r.status = status;
    setTabBadge('requests', items.filter((r) => r.status === 'new').length);
    render();
  } catch (err) {
    if (err.message !== 'unauthorized') setStatus(err.message, 'error');
  }
}

async function remove(item) {
  if (!confirm(`${item.name || formatPhone(item.phone)} talebi silinsin mi?`)) return;
  version++;
  try {
    await api('DELETE', `/api/requests?id=${encodeURIComponent(item.id)}`);
    items = items.filter((r) => r.id !== item.id);
    setTabBadge('requests', items.filter((r) => r.status === 'new').length);
    render();
  } catch (err) {
    if (err.message !== 'unauthorized') setStatus(err.message, 'error');
  }
}

function card(r) {
  const type = r.type === 'Diğer' ? (r.typeOther || 'Diğer') : r.type;
  const called = r.status === 'called';
  return el('article', { class: `panel rq${called ? ' called' : ''}` }, [
    el('div', { class: 'rq-head' }, [
      el('h3', { class: 'rq-type', text: type }),
      el('span', { class: `lc-status ${called ? 'past' : 'new'}`, text: called ? 'Arandı' : 'Yeni' }),
    ]),
    el('p', { class: 'rq-when', text: `${fmtDay(r.date)} · ${r.duration}` }),
    el('div', { class: 'rq-contact' }, [
      el('a', { class: 'btn primary rq-call', href: `tel:${r.phone}`, text: `Ara · ${formatPhone(r.phone)}` }),
      r.name ? el('span', { class: 'rq-name', text: r.name }) : null,
    ]),
    r.note ? el('p', { class: 'rq-note', text: r.note }) : null,
    el('div', { class: 'rq-foot' }, [
      el('span', { class: 'rq-received', text: `Geldi: ${received.format(new Date(r.createdAt))}` }),
      el('button', {
        type: 'button',
        class: 'btn',
        text: called ? 'Yeniye al' : 'Arandı olarak işaretle',
        onclick: () => setStatusOf(r, called ? 'new' : 'called'),
      }),
      el('button', { type: 'button', class: 'btn ghost danger', text: 'Sil', onclick: () => remove(r) }),
    ]),
  ]);
}

function render() {
  if (!listEl) return;
  const counts = {
    new: items.filter((r) => r.status === 'new').length,
    called: items.filter((r) => r.status === 'called').length,
    all: items.length,
  };
  filtersEl.replaceChildren(...FILTERS.map(([key, label]) => el('button', {
    type: 'button',
    class: `rq-filter${filter === key ? ' active' : ''}`,
    text: `${label} (${counts[key]})`,
    'aria-pressed': String(filter === key),
    onclick: () => { filter = key; render(); },
  })));
  if (!loaded) {
    listEl.replaceChildren(el('p', { class: 'hint', text: 'Yükleniyor…' }));
    return;
  }
  const shown = items.filter((r) => filter === 'all' || r.status === filter);
  listEl.replaceChildren(...(shown.length
    ? shown.map(card)
    : [el('p', { class: 'lc-empty', text: items.length ? 'Bu filtrede talep yok.' : 'Henüz talep yok.' })]));
}

export const requestsTab = {
  id: 'requests',
  label: 'Talepler',
  mount(container) {
    filtersEl = el('div', { class: 'rq-filters', role: 'group', 'aria-label': 'Filtre' });
    listEl = el('div', { class: 'rq-list' });
    container.append(
      el('p', { class: 'hint rq-intro', text: 'Sitedeki "Organizasyon için teklif al" formundan gelen talepler. Aradıktan sonra "Arandı" olarak işaretleyin.' }),
      filtersEl,
      listEl,
    );
    render();
  },
  onShow: load,
};

// Panel açıkken rozet güncel kalsın (sayfa görünürken 2 dakikada bir).
export function startRequestPolling() {
  load();
  setInterval(() => {
    // Çıkış yapıldıysa ya da oturum düştüyse sorma: giriş ekranında yazarken odak kaymasın.
    if (!session.token || document.getElementById('editorView').hidden) return;
    if (document.visibilityState === 'visible') load();
  }, REFRESH_MS);
}
