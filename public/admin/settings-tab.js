// Ayarlar sekmesi: kafe bilgileri (menüyle birlikte "Kaydet ve Yayınla" ile yayınlanır).
import { el } from './core.js';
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
    menuState.onChange(render);
  },
  usesMenuSave: true,
  isDirty: () => menuState.dirty,
  save: () => menuState.save(),
};
