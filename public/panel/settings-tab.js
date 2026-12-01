// Ayarlar sekmesi: kafe bilgileri (menüyle birlikte "Kaydet ve Yayınla" ile yayınlanır).
import { el, api } from './core.js';
import { menuState } from './menu-state.js';
import { downloadAllQr, downloadBytes, qrPng, tableUrl, fileName } from './qr.js';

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
    container.append(featuresPanel());
    container.append(tablesPanel());
    menuState.onChange(render);
  },
  onShow: () => { loadTables(); loadFeatures(); loadPicker(); },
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
    qrBlock(),
  ]);
}

// ---------- Ek özellikler (boş masa, masadan sipariş, paket) — düğmeye basınca hemen kaydedilir ----------

const FEATURES = [
  ['freeTables', 'Boş masa durumu', 'Açıkken sitede "Şu an 5 masa boş" yazar (açık adisyonu olmayan masalar boş sayılır).'],
  ['tableOrders', 'Masadan sipariş', 'Açıkken masa QR\'ları çalışır: müşteri menüden seçip sipariş gönderir, garson çağırır, hesap ister. Kapalıyken QR sayfası "Bu hizmet şu an kullanılamıyor" der.'],
  ['delivery', 'Paket sipariş', 'Açıkken sitede "Paket sipariş" düğmesi çıkar: müşteri menüden seçip adresini yazar ya da aşağıda seçtiğiniz numarayı arar. Ödeme kapıda nakit.'],
];
const featureInputs = {};
let featuresMsg;

function setFeatureInputs(features) {
  for (const [key] of FEATURES) featureInputs[key].checked = Boolean(features[key]);
}

async function loadFeatures() {
  try {
    const data = await api('GET', '/api/orders?rev=-1');
    setFeatureInputs(data.features);
    renderPhones(data.phones);
  } catch { /* oturum yoksa giriş ekranı açılır */ }
}

async function saveFeatures(changed) {
  const body = { action: 'features' };
  for (const [key] of FEATURES) body[key] = featureInputs[key].checked;
  for (const [key] of FEATURES) featureInputs[key].disabled = true;
  featuresMsg.className = 'tables-msg';
  featuresMsg.textContent = 'Kaydediliyor…';
  try {
    const data = await api('POST', '/api/orders', body);
    setFeatureInputs(data.features);
    featuresMsg.className = 'tables-msg ok';
    featuresMsg.textContent = 'Kaydedildi ✓';
    window.dispatchEvent(new CustomEvent('barlas:features', { detail: data.features }));
  } catch (err) {
    changed.checked = !changed.checked; // kaydedilemedi: eski hâline dön
    featuresMsg.className = 'tables-msg error';
    featuresMsg.textContent = err.message === 'unauthorized' ? '' : err.message;
  } finally {
    for (const [key] of FEATURES) featureInputs[key].disabled = false;
  }
}

function featuresPanel() {
  featuresMsg = el('span', { class: 'tables-msg', role: 'status' });
  const rows = FEATURES.map(([key, title, hint]) => {
    const input = el('input', { type: 'checkbox', onchange: (e) => saveFeatures(e.target) });
    featureInputs[key] = input;
    return el('label', { class: 'feature-row' }, [
      el('span', { class: 'switch' }, [input, el('span', { class: 'slider' })]),
      el('span', { class: 'feature-text' }, [el('strong', { text: title }), el('span', { class: 'hint', text: hint })]),
    ]);
  });
  return el('section', { class: 'panel' }, [
    el('h2', { text: 'Ek Özellikler' }),
    ...rows,
    el('div', { class: 'tables-actions' }, [featuresMsg]),
    el('p', { class: 'hint', text: 'Bu düğmeler yalnızca bu özellikleri açıp kapatır; menü sitesi her zaman açık kalır.' }),
    phonesBlock(),
  ]);
}

// ---------- Paket için aranacak numara: kişi listesi + "bugün aranacak" seçimi ----------

const MAX_PEOPLE = 10;
let phonesList;
let phonesMsg;
let phones = { people: [], active: -1 };

function showPhonesMsg(text, kind = '') {
  phonesMsg.className = `tables-msg ${kind}`.trim();
  phonesMsg.textContent = text;
}

function renderPhones(data) {
  if (data) phones = { people: data.people.map((p) => ({ ...p })), active: data.active };
  if (!phonesList) return;
  const rows = phones.people.map((p, i) => el('div', { class: 'phone-row' }, [
    el('label', { class: 'phone-pick', title: 'Bugün bu numara aranacak' }, [
      el('input', {
        type: 'radio',
        name: 'todayPhone',
        checked: phones.active === i,
        onchange: () => { phones.active = i; savePhones(`Bugün ${p.name || 'bu kişi'} aranacak ✓`); },
      }),
      el('span', { text: 'Bugün' }),
    ]),
    el('input', { type: 'text', value: p.name, placeholder: 'Ad', maxLength: 30, 'aria-label': 'Ad', oninput: (e) => { p.name = e.target.value; } }),
    el('input', { type: 'tel', value: p.phone, placeholder: '05xx xxx xx xx', maxLength: 20, 'aria-label': 'Telefon', oninput: (e) => { p.phone = e.target.value; } }),
    el('button', {
      type: 'button',
      class: 'icon-btn',
      text: '✕',
      title: 'Kişiyi sil',
      'aria-label': 'Kişiyi sil',
      onclick: () => {
        phones.people.splice(i, 1);
        if (phones.active === i) phones.active = -1;
        else if (phones.active > i) phones.active -= 1;
        renderPhones();
      },
    }),
  ]));
  phonesList.replaceChildren(...(rows.length ? rows : [el('p', { class: 'hint', text: 'Henüz kişi yok. "+ Kişi ekle" ile ekleyin.' })]));
}

async function savePhones(okText = 'Kaydedildi ✓') {
  showPhonesMsg('Kaydediliyor…');
  try {
    const data = await api('POST', '/api/orders', { action: 'phones', ...phones });
    const dropped = phones.people.length - data.phones.people.length;
    renderPhones(data.phones);
    if (dropped) showPhonesMsg(`${dropped} kişi kaydedilmedi: ad ve geçerli telefon (en az 10 rakam) gerekli`, 'error');
    else showPhonesMsg(data.phones.active < 0 && data.phones.people.length ? 'Kaydedildi — bugün aranacak kişiyi seçin' : okText, 'ok');
  } catch (err) {
    showPhonesMsg(err.message === 'unauthorized' ? '' : err.message, 'error');
  }
}

function phonesBlock() {
  phonesList = el('div', { class: 'phone-list' });
  phonesMsg = el('span', { class: 'tables-msg', role: 'status' });
  const add = el('button', {
    type: 'button',
    class: 'btn',
    text: '+ Kişi ekle',
    onclick: () => {
      if (phones.people.length >= MAX_PEOPLE) return showPhonesMsg(`En fazla ${MAX_PEOPLE} kişi eklenebilir`, 'error');
      phones.people.push({ name: '', phone: '' });
      renderPhones();
      phonesList.querySelector('.phone-row:last-child input[type="text"]')?.focus();
    },
  });
  const save = el('button', { type: 'button', class: 'btn primary', text: 'Numaraları kaydet', onclick: () => savePhones() });
  renderPhones();
  return el('div', { class: 'qr-block' }, [
    el('h3', { text: 'Paket için aranacak numara' }),
    el('p', { class: 'hint', text: 'Kişileri bir kez kaydedin. Her gün o gün duran kişinin yanındaki "Bugün"e dokunmanız yeterli; paket sayfasında bu numara görünür. Seçili kişi yoksa kafe telefonu görünür.' }),
    phonesList,
    el('div', { class: 'tables-actions' }, [add, save, phonesMsg]),
  ]);
}

// ---------- Masa QR'ları ----------

let loadPicker = () => {};

function qrBlock() {
  const msg = el('span', { class: 'tables-msg', role: 'status' });
  const show = (text, kind = '') => { msg.className = `tables-msg ${kind}`.trim(); msg.textContent = text; };
  const fail = (err) => show(err.message === 'unauthorized' ? '' : err.message, 'error');

  const all = el('button', {
    type: 'button',
    class: 'btn',
    text: 'Sipariş için QR üret',
    onclick: async () => {
      all.disabled = true;
      show('QR kodları hazırlanıyor…');
      try {
        const { tokens } = await api('POST', '/api/orders', { action: 'tokens' });
        const n = await downloadAllQr(tokens);
        show(n ? `${n} masanın QR'ı indirildi ✓` : 'Hiç masa yok', n ? 'ok' : 'error');
        refreshPicker(tokens);
      } catch (err) {
        fail(err);
      } finally {
        all.disabled = false;
      }
    },
  });

  const picker = el('select', { 'aria-label': 'Masa seçin' });
  const refreshPicker = (tokens) => {
    picker.replaceChildren(...Object.entries(tokens).map(([id, t]) => el('option', { value: id, text: t.label })));
  };
  // Tek masanın QR'ı (kodu değiştirmez): yeni eklenen ya da yıpranan QR için, bütün zip'i indirmeden.
  const one = el('button', {
    type: 'button',
    class: 'btn',
    text: 'Bu masanın QR\'ını indir',
    onclick: async () => {
      if (!picker.value) return show('Masa bulunamadı, sayfayı yenileyin', 'error');
      one.disabled = true;
      try {
        const { tokens } = await api('POST', '/api/orders', { action: 'tokens' });
        const t = tokens[picker.value];
        if (!t) throw new Error('Bu masa artık yok, sayfayı yenileyin');
        downloadBytes(await qrPng(tableUrl(t.token), t.label), fileName(t.label), 'image/png');
        show(`${t.label} QR'ı indirildi ✓`, 'ok');
      } catch (err) {
        fail(err);
      } finally {
        one.disabled = false;
      }
    },
  });

  const renew = el('button', {
    type: 'button',
    class: 'btn ghost',
    text: 'Bu masanın QR\'ını yenile',
    onclick: async () => {
      if (!picker.value) return show('Önce "Sipariş için QR üret"e basın', 'error');
      const label = picker.selectedOptions[0].textContent;
      if (!confirm(`${label} için yeni QR üretilsin mi? Masadaki eski QR çalışmaz olacak, yenisini basıp koymanız gerekir.`)) return;
      renew.disabled = true;
      try {
        const data = await api('POST', '/api/orders', { action: 'renew', table: picker.value });
        downloadBytes(await qrPng(tableUrl(data.token), data.label), fileName(data.label), 'image/png');
        show(`${data.label} için yeni QR indirildi ✓`, 'ok');
      } catch (err) {
        fail(err);
      } finally {
        renew.disabled = false;
      }
    },
  });

  // Seçici, sekme açılınca ve masa sayısı değişince mevcut kodlarla dolar
  // (eksik masalara kod üretilir; var olan QR'lar değişmez).
  loadPicker = () => api('POST', '/api/orders', { action: 'tokens' }).then((d) => refreshPicker(d.tokens)).catch(() => {});
  window.addEventListener('barlas:tables', loadPicker);

  return el('div', { class: 'qr-block' }, [
    el('h3', { text: 'Masa QR kodları' }),
    el('p', { class: 'hint', text: 'Her masa için ayrı QR üretilir ve zip dosyası olarak iner. Yazdırıp masalara koyun. QR\'lar yalnızca "Masadan sipariş" açıkken çalışır. Tekrar üretmek masalardaki QR\'ları değiştirmez.' }),
    el('div', { class: 'tables-actions' }, [all, msg]),
    el('div', { class: 'tables-actions' }, [picker, one, renew]),
    el('p', { class: 'hint', text: '"İndir" masanın mevcut QR\'ını verir (yeni eklenen masa için). "Yenile" yalnızca QR kopyalandıysa: eski QR çalışmaz olur.' }),
  ]);
}
