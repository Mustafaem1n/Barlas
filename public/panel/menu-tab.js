// Menü sekmesi: kategoriler, ürünler, toplu fiyat güncelleme.
import { el, iconBtn, setStatus } from './core.js';
import { menuState } from './menu-state.js';
import { photoCell } from './image.js';
import { ICON_CHOICES, autoIcon } from '../shared/icons.mjs';

let root;
let categoriesEl;
let bulkCategory;

const m = () => menuState.menu;
const dirty = () => menuState.markDirty();

export const menuTab = {
  id: 'menu',
  label: 'Menü',
  mount(container) {
    root = container;
    bulkCategory = el('select', { 'aria-label': 'Kategori' });
    const bulkPercent = el('input', { type: 'number', step: 'any', placeholder: '% oran', 'aria-label': 'Yüzde' });

    categoriesEl = el('div', { class: 'categories' });

    root.append(
      el('section', { class: 'panel' }, [
        el('h2', { text: 'Toplu Fiyat Güncelleme' }),
        el('div', { class: 'bulk' }, [
          bulkPercent,
          bulkCategory,
          el('button', { type: 'button', class: 'btn', text: 'Uygula', onclick: () => applyBulk(bulkPercent) }),
        ]),
        el('p', { class: 'hint', text: '%10 zam için 10, %5 indirim için -5 yazın. "Kaydet ve Yayınla"ya basana kadar menüde görünmez.' }),
      ]),
      categoriesEl,
      el('button', { type: 'button', class: 'btn add-cat', text: '+ Kategori Ekle', onclick: addCategory }),
    );

    menuState.onChange(render);
    menuState.addValidator(validate);
  },
  usesMenuSave: true,
  isDirty: () => menuState.dirty,
  save: () => menuState.save(),
};

function render() {
  if (!m()) return;
  renderBulkOptions();
  categoriesEl.replaceChildren(...m().categories.map(categoryCard));
}

function renderBulkOptions() {
  const current = bulkCategory.value;
  bulkCategory.replaceChildren(
    el('option', { value: '', text: 'Tüm kategoriler' }),
    ...m().categories.map((cat, i) => el('option', { value: String(i), text: cat.name || `Kategori ${i + 1}` })),
  );
  if ([...bulkCategory.options].some((o) => o.value === current)) bulkCategory.value = current;
}

function move(list, index, delta) {
  const j = index + delta;
  if (j < 0 || j >= list.length) return;
  [list[index], list[j]] = [list[j], list[index]];
  dirty();
  render();
}

function addCategory() {
  m().categories.push({ name: '', items: [] });
  dirty();
  render();
  categoriesEl.lastElementChild.querySelector('.cat-name').focus();
}

function categoryCard(cat, ci) {
  const cats = m().categories;
  return el('section', { class: 'panel category' }, [
    el('div', { class: 'cat-head' }, [
      iconPicker(cat),
      el('input', {
        type: 'text',
        class: 'cat-name',
        value: cat.name || '',
        placeholder: 'Kategori adı',
        'aria-label': 'Kategori adı',
        oninput: (e) => {
          cat.name = e.target.value;
          e.target.classList.remove('invalid');
          dirty();
          renderBulkOptions();
          const pick = e.target.parentElement.querySelector('.icon-pick');
          if (pick && !cat.icon) pick.textContent = autoIcon(cat.name);
        },
      }),
      el('span', { class: 'muted', text: `${cat.items.length} ürün` }),
      iconBtn('↑', 'Kategoriyi yukarı taşı', () => move(cats, ci, -1), ci === 0),
      iconBtn('↓', 'Kategoriyi aşağı taşı', () => move(cats, ci, 1), ci === cats.length - 1),
      iconBtn('✕', 'Kategoriyi sil', () => {
        const label = cat.name || 'Bu';
        if (!confirm(`"${label}" kategorisi ve içindeki ${cat.items.length} ürün silinsin mi?`)) return;
        cats.splice(ci, 1);
        dirty();
        render();
      }, false, 'danger'),
    ]),
    cat.items.length
      ? el('div', { class: 'items-head' }, ['', 'Ürün', 'Açıklama', 'Fiyat (₺)', 'Favori', 'Satışta', ''].map((t) => el('span', { text: t })))
      : null,
    el('div', { class: 'items' }, cat.items.map((item, ii) => itemRow(cat, item, ii))),
    el('button', {
      type: 'button',
      class: 'btn add-item',
      text: '+ Ürün Ekle',
      onclick: () => {
        cat.items.push({ name: '', description: '', price: '', popular: false, available: true, image: '' });
        dirty();
        render();
        const rows = categoriesEl.children[ci].querySelectorAll('.item');
        rows[rows.length - 1].querySelector('.i-name').focus();
      },
    }),
  ]);
}

// Kategori simgesi: listeden seçilir; "Otomatik" ise addan seçilir.
let openPicker = null;
document.addEventListener('click', (e) => {
  if (openPicker && !openPicker.contains(e.target)) {
    openPicker.querySelector('.icon-pop').hidden = true;
    openPicker = null;
  }
});

function iconPicker(cat) {
  const current = () => cat.icon || autoIcon(cat.name);
  const btn = el('button', {
    type: 'button',
    class: `icon-pick${cat.icon ? '' : ' auto'}`,
    title: cat.icon ? 'Kategori simgesi' : 'Kategori simgesi (otomatik)',
    'aria-label': 'Kategori simgesini seç',
    text: current(),
  });
  const choose = (icon) => {
    cat.icon = icon;
    dirty();
    btn.textContent = current();
    btn.classList.toggle('auto', !icon);
    btn.title = icon ? 'Kategori simgesi' : 'Kategori simgesi (otomatik)';
    pop.hidden = true;
    openPicker = null;
    pop.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b.dataset.icon || '') === (icon || '')));
  };
  const pop = el('div', { class: 'icon-pop', hidden: true, role: 'listbox', 'aria-label': 'Simgeler' }, [
    el('button', {
      type: 'button',
      class: `icon-auto${cat.icon ? '' : ' on'}`,
      'data-icon': '',
      text: 'Otomatik (addan seç)',
      onclick: () => choose(''),
    }),
    el('div', { class: 'icon-grid' }, ICON_CHOICES.map((ic) => el('button', {
      type: 'button',
      class: cat.icon === ic ? 'on' : '',
      'data-icon': ic,
      'aria-label': ic,
      text: ic,
      onclick: () => choose(ic),
    }))),
  ]);
  const wrap = el('div', { class: 'icon-wrap' }, [btn, pop]);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = pop.hidden;
    if (openPicker && openPicker !== wrap) openPicker.querySelector('.icon-pop').hidden = true;
    pop.hidden = !willOpen;
    openPicker = willOpen ? wrap : null;
    if (willOpen) btn.textContent = current();
  });
  return wrap;
}

function toggle(item, key, label) {
  const checked = key === 'available' ? item.available !== false : Boolean(item[key]);
  return el('label', { class: 'switch', title: label }, [
    el('input', {
      type: 'checkbox',
      checked,
      'aria-label': label,
      onchange: (e) => {
        item[key] = e.target.checked;
        if (key === 'available') e.target.closest('.item').classList.toggle('off', !e.target.checked);
        dirty();
      },
    }),
    el('span', { class: 'slider' }),
    el('span', { class: 'lbl', text: label }),
  ]);
}


function itemRow(cat, item, ii) {
  const items = cat.items;
  return el('div', { class: item.available === false ? 'item off' : 'item' }, [
    photoCell(item, dirty),
    el('input', {
      type: 'text',
      class: 'i-name',
      value: item.name || '',
      placeholder: 'Ürün adı',
      'aria-label': 'Ürün adı',
      oninput: (e) => { item.name = e.target.value; e.target.classList.remove('invalid'); dirty(); },
    }),
    el('input', {
      type: 'text',
      class: 'i-desc',
      value: item.description || '',
      placeholder: 'Açıklama (isteğe bağlı)',
      'aria-label': 'Açıklama',
      oninput: (e) => { item.description = e.target.value; dirty(); },
    }),
    el('input', {
      type: 'number',
      class: 'i-price',
      value: item.price === '' || item.price == null ? '' : String(item.price),
      min: '0',
      step: 'any',
      inputMode: 'decimal',
      placeholder: '0',
      'aria-label': 'Fiyat',
      oninput: (e) => {
        item.price = e.target.value === '' ? '' : Number(e.target.value);
        e.target.classList.remove('invalid');
        dirty();
      },
    }),
    toggle(item, 'popular', 'Favori'),
    toggle(item, 'available', 'Satışta'),
    el('div', { class: 'row-actions' }, [
      iconBtn('↑', 'Yukarı taşı', () => move(items, ii, -1), ii === 0),
      iconBtn('↓', 'Aşağı taşı', () => move(items, ii, 1), ii === items.length - 1),
      iconBtn('✕', 'Ürünü sil', () => {
        if (item.name && !confirm(`"${item.name}" silinsin mi?`)) return;
        items.splice(ii, 1);
        dirty();
        render();
      }, false, 'danger'),
    ]),
  ]);
}

function validate() {
  if (!m()) return null;
  let firstError = null;
  const catEls = categoriesEl.children;
  m().categories.forEach((cat, ci) => {
    const catEl = catEls[ci];
    if (!String(cat.name || '').trim()) {
      catEl.querySelector('.cat-name').classList.add('invalid');
      firstError = firstError || `${ci + 1}. kategorinin adı boş`;
    }
    const rows = catEl.querySelectorAll('.item');
    cat.items.forEach((item, ii) => {
      if (!String(item.name || '').trim()) {
        rows[ii].querySelector('.i-name').classList.add('invalid');
        firstError = firstError || `"${cat.name}" kategorisinde adı boş ürün var`;
      }
      const p = Number(item.price);
      if (item.price === '' || item.price == null || !Number.isFinite(p) || p < 0) {
        rows[ii].querySelector('.i-price').classList.add('invalid');
        firstError = firstError || `"${item.name || 'İsimsiz ürün'}" için geçerli bir fiyat girin`;
      }
    });
  });
  if (firstError) showTabOfInvalid();
  return firstError;
}

// Hata varsa kullanıcı Ayarlar sekmesindeyken bile Menü sekmesine geçilsin.
let showTabOfInvalid = () => {};
export function onInvalid(fn) { showTabOfInvalid = fn; }

function applyBulk(bulkPercent) {
  const pct = Number(bulkPercent.value);
  if (!pct || !Number.isFinite(pct)) {
    setStatus('Toplu güncelleme için bir yüzde girin', 'error');
    return;
  }
  const catIndex = bulkCategory.value;
  const targets = catIndex === '' ? m().categories : [m().categories[Number(catIndex)]];
  const count = targets.reduce((n, c) => n + c.items.length, 0);
  const verb = pct > 0 ? 'artırılacak' : 'azaltılacak';
  if (!confirm(`${count} ürünün fiyatı %${Math.abs(pct)} ${verb}. Devam edilsin mi?`)) return;

  targets.forEach((cat) => cat.items.forEach((item) => {
    if (item.price === '' || !Number.isFinite(Number(item.price))) return;
    // Yuvarlama yok; yalnızca kuruş hassasiyeti (ör. 104,50 ₺) korunur.
    const p = Number(item.price) * (1 + pct / 100);
    item.price = Math.max(0, Math.round(p * 100) / 100);
  }));
  bulkPercent.value = '';
  render();
  dirty();
}

