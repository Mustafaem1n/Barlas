// Ayarlar sekmesi: kafe bilgileri (menüyle birlikte "Kaydet ve Yayınla" ile yayınlanır).
import { el, api } from './core.js';
import { menuState } from './menu-state.js';

const CAFE_FIELDS = [
  ['name', 'Kafe adı'],
  ['slogan', 'Slogan'],
  ['address', 'Adres'],
  ['phone', 'Telefon'],
  ['instagram', 'Instagram kullanıcı adı'],
  ['hours', 'Çalışma saatleri'],
  ['legalName', 'KVKK metninde görünecek işletme adı'],
];

let fieldsEl;

function render() {
  const cafe = menuState.menu ? menuState.menu.cafe : null;
  if (!cafe) return;
  fieldsEl.replaceChildren(...CAFE_FIELDS.map(([key, label]) =>
    el('label', { class: 'field' }, [
      el('span', { text: label }),
      el('input', {
        type: 'text',
        value: cafe[key] || '',
        placeholder: key === 'legalName' ? 'Boş bırakılırsa kafe adı kullanılır' : '',
        oninput: (e) => { menuState.menu.cafe[key] = e.target.value; menuState.markDirty(); },
      }),
    ])));
}

export const settingsTab = {
  id: 'settings',
  label: 'Ayarlar',
  mount(container) {
    fieldsEl = el('div', { class: 'grid' });
    container.append(el('section', { class: 'panel' }, [
      el('h2', { text: 'Kafe Bilgileri' }),
      fieldsEl,
      el('p', { class: 'hint', text: 'Bu bilgiler menünün başında ve altında görünür. Değişiklikler "Kaydet ve Yayınla" ile yayına girer.' }),
    ]));
    container.append(tablesPanel());
    menuState.onChange(render);
  },
  onShow: loadTables,
  usesMenuSave: true,
  isDirty: () => menuState.dirty,
  save: () => menuState.save(),
};

// ---------- Masa sayıları (adisyon) — menüden bağımsız, kendi Kaydet düğmesiyle ----------

let salonIn;
let gardenIn;
let tablesMsg;

async function loadTables() {
  try {
    const data = await api('GET', '/api/tabs');
    salonIn.value = String(data.settings.salon);
    gardenIn.value = String(data.settings.garden);
  } catch { /* oturum yoksa giriş ekranı açılır */ }
}

function tablesPanel() {
  salonIn = el('input', { type: 'number', min: '0', max: '200', step: '1', inputMode: 'numeric' });
  gardenIn = el('input', { type: 'number', min: '0', max: '200', step: '1', inputMode: 'numeric' });
  tablesMsg = el('span', { class: 'tables-msg', role: 'status' });
  const save = el('button', {
    type: 'button',
    class: 'btn primary',
    text: 'Masa sayılarını kaydet',
    onclick: async () => {
      save.disabled = true;
      tablesMsg.className = 'tables-msg';
      tablesMsg.textContent = 'Kaydediliyor…';
      try {
        const data = await api('PUT', '/api/tabs/settings', { salon: salonIn.value, garden: gardenIn.value });
        salonIn.value = String(data.settings.salon);
        gardenIn.value = String(data.settings.garden);
        tablesMsg.className = 'tables-msg ok';
        tablesMsg.textContent = 'Kaydedildi ✓';
        window.dispatchEvent(new Event('barlas:tables'));
      } catch (err) {
        tablesMsg.className = 'tables-msg error';
        tablesMsg.textContent = err.message === 'unauthorized' ? '' : err.message;
      } finally {
        save.disabled = false;
      }
    },
  });
  return el('section', { class: 'panel' }, [
    el('h2', { text: 'Masalar' }),
    el('div', { class: 'grid' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Salon masa sayısı' }), salonIn]),
      el('label', { class: 'field' }, [el('span', { text: 'Bahçe masa sayısı' }), gardenIn]),
    ]),
    el('div', { class: 'tables-actions' }, [save, tablesMsg]),
    el('p', { class: 'hint', text: 'Adisyondaki masa kutucukları buna göre oluşur. Açık hesabı olan bir masa, sayı azaltılarak kaldırılamaz.' }),
  ]);
}
