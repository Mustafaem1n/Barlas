(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const TOKEN_KEY = 'barlas_admin_token';

  let token = sessionStorage.getItem(TOKEN_KEY);
  let menu = null;
  let dirty = false;

  const CAFE_FIELDS = [
    ['name', 'Kafe adı'],
    ['slogan', 'Slogan'],
    ['address', 'Adres'],
    ['phone', 'Telefon'],
    ['instagram', 'Instagram kullanıcı adı'],
    ['hours', 'Çalışma saatleri'],
  ];

  // ---------- yardımcılar ----------

  function el(tag, props = {}, children = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c != null) e.append(c);
    return e;
  }

  function iconBtn(symbol, label, onClick, disabled = false, extra = '') {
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

  function setStatus(message, kind = '') {
    const s = $('#status');
    s.textContent = message;
    s.className = `status ${kind}`.trim();
  }

  function markDirty() {
    dirty = true;
    setStatus('Kaydedilmemiş değişiklikler var', 'warn');
  }

  function normalize(data) {
    const m = JSON.parse(JSON.stringify(data && typeof data === 'object' ? data : {}));
    m.cafe = m.cafe || {};
    m.categories = Array.isArray(m.categories) ? m.categories : [];
    m.categories.forEach((c) => { c.items = Array.isArray(c.items) ? c.items : []; });
    return m;
  }

  function clearToken() {
    token = null;
    sessionStorage.removeItem(TOKEN_KEY);
  }

  async function api(method, url, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try {
      res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch {
      throw new Error('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.');
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && method !== 'POST') {
      clearToken();
      showLogin(dirty
        ? 'Oturum süresi doldu, tekrar giriş yapın. Değişiklikleriniz korunuyor.'
        : 'Oturum süresi doldu, tekrar giriş yapın.');
      throw new Error('unauthorized');
    }
    if (!res.ok) throw new Error(data.error || 'İşlem başarısız');
    return data;
  }

  // ---------- görünümler ----------

  function showLogin(message = '') {
    $('#editorView').hidden = true;
    $('#loginView').hidden = false;
    $('#loginError').textContent = message;
    ($('#username').value ? $('#password') : $('#username')).focus();
  }

  function showEditor() {
    $('#loginView').hidden = true;
    $('#editorView').hidden = false;
    render();
  }

  async function loadMenu() {
    const data = await api('GET', '/api/menu');
    // Panelden hiç kayıt yapılmadıysa menu.js'teki başlangıç menüsüyle açılır.
    menu = normalize(data.menu || window.MENU);
    dirty = false;
    showEditor();
    setStatus(data.menu ? '' : 'Başlangıç menüsü yüklendi — ilk kaydınızla yayına girer', data.menu ? '' : 'warn');
  }

  // ---------- çizim ----------

  function render() {
    renderCafe();
    renderBulkOptions();
    renderCategories();
  }

  function renderCafe() {
    $('#cafeFields').replaceChildren(...CAFE_FIELDS.map(([key, label]) =>
      el('label', { class: 'field' }, [
        el('span', { text: label }),
        el('input', {
          type: 'text',
          value: menu.cafe[key] || '',
          oninput: (e) => { menu.cafe[key] = e.target.value; markDirty(); },
        }),
      ])
    ));
  }

  function renderBulkOptions() {
    const select = $('#bulkCategory');
    const current = select.value;
    select.replaceChildren(
      el('option', { value: '', text: 'Tüm kategoriler' }),
      ...menu.categories.map((cat, i) => el('option', { value: String(i), text: cat.name || `Kategori ${i + 1}` }))
    );
    if ([...select.options].some((o) => o.value === current)) select.value = current;
  }

  function renderCategories() {
    $('#categories').replaceChildren(...menu.categories.map(categoryCard));
  }

  function move(list, index, delta) {
    const j = index + delta;
    if (j < 0 || j >= list.length) return;
    [list[index], list[j]] = [list[j], list[index]];
    markDirty();
    render();
  }

  function categoryCard(cat, ci) {
    const cats = menu.categories;
    return el('section', { class: 'panel category' }, [
      el('div', { class: 'cat-head' }, [
        el('input', {
          type: 'text',
          class: 'cat-name',
          value: cat.name || '',
          placeholder: 'Kategori adı',
          oninput: (e) => { cat.name = e.target.value; e.target.classList.remove('invalid'); markDirty(); renderBulkOptions(); },
        }),
        el('span', { class: 'muted', text: `${cat.items.length} ürün` }),
        iconBtn('↑', 'Kategoriyi yukarı taşı', () => move(cats, ci, -1), ci === 0),
        iconBtn('↓', 'Kategoriyi aşağı taşı', () => move(cats, ci, 1), ci === cats.length - 1),
        iconBtn('✕', 'Kategoriyi sil', () => {
          const label = cat.name || 'Bu';
          if (!confirm(`"${label}" kategorisi ve içindeki ${cat.items.length} ürün silinsin mi?`)) return;
          cats.splice(ci, 1);
          markDirty();
          render();
        }, false, 'danger'),
      ]),
      cat.items.length
        ? el('div', { class: 'items-head' }, ['Ürün', 'Açıklama', 'Fiyat (₺)', 'Favori', 'Satışta', ''].map((t) => el('span', { text: t })))
        : null,
      el('div', { class: 'items' }, cat.items.map((item, ii) => itemRow(cat, item, ii))),
      el('button', {
        type: 'button',
        class: 'btn add-item',
        text: '+ Ürün Ekle',
        onclick: () => {
          cat.items.push({ name: '', description: '', price: '', popular: false, available: true });
          markDirty();
          renderCategories();
          const rows = $('#categories').children[ci].querySelectorAll('.item');
          rows[rows.length - 1].querySelector('.i-name').focus();
        },
      }),
    ]);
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
          markDirty();
        },
      }),
      el('span', { class: 'slider' }),
      el('span', { class: 'lbl', text: label }),
    ]);
  }

  function itemRow(cat, item, ii) {
    const items = cat.items;
    return el('div', { class: item.available === false ? 'item off' : 'item' }, [
      el('input', {
        type: 'text',
        class: 'i-name',
        value: item.name || '',
        placeholder: 'Ürün adı',
        oninput: (e) => { item.name = e.target.value; e.target.classList.remove('invalid'); markDirty(); },
      }),
      el('input', {
        type: 'text',
        class: 'i-desc',
        value: item.description || '',
        placeholder: 'Açıklama (isteğe bağlı)',
        oninput: (e) => { item.description = e.target.value; markDirty(); },
      }),
      el('input', {
        type: 'number',
        class: 'i-price',
        value: item.price === '' || item.price == null ? '' : String(item.price),
        min: '0',
        step: 'any',
        inputMode: 'decimal',
        placeholder: '0',
        oninput: (e) => {
          item.price = e.target.value === '' ? '' : Number(e.target.value);
          e.target.classList.remove('invalid');
          markDirty();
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
          markDirty();
          render();
        }, false, 'danger'),
      ]),
    ]);
  }

  // ---------- kaydetme ----------

  function validate() {
    let firstError = null;
    const catEls = $('#categories').children;
    menu.categories.forEach((cat, ci) => {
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
    return firstError;
  }

  async function save() {
    if ($('#editorView').hidden) return;
    const error = validate();
    if (error) {
      setStatus(error, 'error');
      const bad = document.querySelector('.invalid');
      if (bad) bad.focus();
      return;
    }
    const btn = $('#saveBtn');
    btn.disabled = true;
    setStatus('Kaydediliyor…');
    try {
      const data = await api('PUT', '/api/menu', menu);
      menu = normalize(data.menu);
      dirty = false;
      render();
      setStatus('Kaydedildi ✓ Menü yayında', 'ok');
    } catch (err) {
      if (err.message !== 'unauthorized') setStatus(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- olaylar ----------

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#loginBtn');
    btn.disabled = true;
    $('#loginError').textContent = '';
    try {
      const data = await api('POST', '/api/login', {
        username: $('#username').value.trim(),
        password: $('#password').value,
      });
      token = data.token;
      sessionStorage.setItem(TOKEN_KEY, token);
      $('#password').value = '';
      if (menu && dirty) {
        showEditor();
        markDirty();
      } else {
        await loadMenu();
      }
    } catch (err) {
      $('#loginError').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  $('#saveBtn').addEventListener('click', save);

  $('#logoutBtn').addEventListener('click', () => {
    if (dirty && !confirm('Kaydedilmemiş değişiklikler kaybolacak. Çıkış yapılsın mı?')) return;
    clearToken();
    menu = null;
    dirty = false;
    showLogin();
  });

  $('#addCategory').addEventListener('click', () => {
    menu.categories.push({ name: '', items: [] });
    markDirty();
    render();
    const cards = $('#categories').children;
    cards[cards.length - 1].querySelector('.cat-name').focus();
  });

  $('#bulkApply').addEventListener('click', () => {
    const pct = Number($('#bulkPercent').value);
    if (!pct || !Number.isFinite(pct)) {
      setStatus('Toplu güncelleme için bir yüzde girin', 'error');
      return;
    }
    const catIndex = $('#bulkCategory').value;
    const step = Number($('#bulkRound').value);
    const targets = catIndex === '' ? menu.categories : [menu.categories[Number(catIndex)]];
    const count = targets.reduce((n, c) => n + c.items.length, 0);
    const verb = pct > 0 ? 'artırılacak' : 'azaltılacak';
    if (!confirm(`${count} ürünün fiyatı %${Math.abs(pct)} ${verb}. Devam edilsin mi?`)) return;

    targets.forEach((cat) => cat.items.forEach((item) => {
      if (item.price === '' || !Number.isFinite(Number(item.price))) return;
      let p = Number(item.price) * (1 + pct / 100);
      p = step > 0 ? Math.round(p / step) * step : Math.round(p * 100) / 100;
      item.price = Math.max(0, p);
    }));
    $('#bulkPercent').value = '';
    renderCategories();
    markDirty();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // ---------- başlangıç ----------

  (async () => {
    if (!token) return showLogin();
    try {
      await api('GET', '/api/login');
      await loadMenu();
    } catch (err) {
      if (err.message !== 'unauthorized') showLogin(err.message);
    }
  })();
})();
