(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const money = new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  const lower = (s) => String(s || '').toLocaleLowerCase('tr-TR');

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Kategoriye simge seçilmemişse addan otomatik seçilir (public/shared/icons.mjs ile aynı kural).
  const FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
  const fold = (s) => lower(s).replace(/[çğıöşü]/g, (c) => FOLD[c]);
  const ICONS = [
    [/sicak|kahve|cay/, '☕'],
    [/soguk|buzlu|serinlet|limonata|frozen/, '🧊'],
    [/tatli|pasta|dondurma|kek/, '🍰'],
    [/kahvalti/, '🍳'],
    [/atistirma|tost|sandvic|aperatif/, '🥪'],
    [/yemek|ana|izgara|burger|pizza|makarna/, '🍽️'],
    [/salata/, '🥗'],
    [/mesrubat|icecek|meyve|su/, '🥤'],
    [/nargile/, '💨'],
  ];
  const iconFor = (name) => (ICONS.find(([re]) => re.test(fold(name))) || [null, '🍽️'])[1];

  const toolbar = $('#toolbar');
  const nav = $('#catNav');
  const main = $('#menu');
  let sections = [];

  // Canlı menü backend'den gelir; ulaşılamazsa (ör. dosya bilgisayarda açıldıysa) menu.js kullanılır.
  async function load() {
    let data = null;
    if (location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/menu', { cache: 'no-store' });
        if (res.ok) data = (await res.json()).menu;
      } catch { /* menu.js'e düş */ }
    }
    data = data || window.MENU;
    if (!data || !Array.isArray(data.categories)) {
      main.replaceChildren(el('p', 'empty', 'Menü yüklenemedi (menu.js bulunamadı).'));
      return;
    }
    render(data);
  }

  function render(menu) {
    const cafe = menu.cafe || {};
    // Diğer modüller (teklif formu) kafe bilgisine buradan ulaşır.
    window.BARLAS_CAFE = cafe;

    if (cafe.name) {
      $('#cafeName').textContent = cafe.name;
      document.title = `${cafe.name} — Menü`;
    }
    $('#cafeSlogan').textContent = cafe.slogan || '';
    $('#cafeHours').textContent = cafe.hours || '';

    // Başta görünen Instagram düğmesi (hesap Ayarlar'dan gelir)
    const insta = $('#heroInsta');
    const handle = String(cafe.instagram || '').replace(/^@/, '').trim();
    insta.hidden = !handle;
    if (handle) {
      insta.href = `https://instagram.com/${encodeURIComponent(handle)}`;
      insta.setAttribute('aria-label', `Instagram'da takip et: @${handle}`);
      insta.querySelector('span').textContent = `@${handle}`;
    }

    nav.replaceChildren();
    main.replaceChildren();

    (menu.categories || []).forEach((cat) => {
      if (!cat.items || !cat.items.length) return;
      const sectionId = `k-${cat.id}`;

      const chip = el('a', 'chip');
      chip.append(el('span', 'chip-ic', cat.icon || iconFor(cat.name)), el('span', 'chip-label', cat.name));
      chip.href = `#${sectionId}`;
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        pinned = document.getElementById(sectionId);
        pinnedUntil = Date.now() + 1200;
        updateActiveChip();
        scrollToSection(sectionId);
      });
      nav.append(chip);

      const section = el('section', 'category');
      section.id = sectionId;
      const title = el('h2', 'category-title', cat.name);
      title.append(el('small', 'category-count', `${cat.items.length} ürün`));
      section.append(title);

      const list = el('ul', 'items');
      cat.items.forEach((item) => {
        const li = el('li', item.available === false ? 'item sold-out' : 'item');
        if (item.popular) li.classList.add('is-fav');
        li.dataset.search = lower(`${item.name} ${item.description || ''} ${cat.name}`);

        // Fotoğraf yalnızca varsa eklenir; yüklenemezse satır fotoğrafsız hâline döner.
        if (item.image) {
          const img = el('img', 'item-photo');
          img.src = `/img/${encodeURIComponent(item.image)}`;
          img.alt = item.name;
          img.width = 104;
          img.height = 104;
          img.loading = 'lazy';
          img.decoding = 'async';
          img.addEventListener('load', () => img.classList.add('loaded'));
          img.addEventListener('error', () => {
            img.remove();
            li.classList.remove('has-photo');
          });
          li.classList.add('has-photo');
          li.append(img);
        }

        // Kart: ad, açıklama, altta bronz fiyat etiketi; favori köşede çapraz şerit.
        const body = el('div', 'item-body');
        body.append(el('h3', 'item-name', item.name));
        body.append(el('p', 'item-desc', item.description || ''));
        body.append(item.available === false
          ? el('span', 'item-price muted', 'Tükendi')
          : el('span', 'item-price', money.format(item.price)));
        li.append(body);
        if (item.popular) li.append(el('span', 'fav-ribbon', 'Favori'));
        list.append(li);
      });

      section.append(list);
      main.append(section);
    });

    if (!main.children.length) {
      main.append(el('p', 'empty', 'Menü yakında burada olacak.'));
    }
    main.append(el('p', 'empty no-results hidden', 'Aramanızla eşleşen ürün bulunamadı.'));

    renderFooter(cafe);
    sections = [...main.querySelectorAll('.category')];
    updateActiveChip();
  }

  function renderFooter(cafe) {
    const footer = $('#footer');
    footer.replaceChildren();
    footer.append(el('div', 'footer-logo', cafe.name || 'Barlas'));
    if (cafe.address) footer.append(el('p', null, cafe.address));
    if (cafe.hours) footer.append(el('p', null, cafe.hours));

    const links = el('p', 'footer-links');
    if (cafe.phone) {
      const a = el('a', null, cafe.phone);
      a.href = `tel:${cafe.phone.replace(/[^\d+]/g, '')}`;
      links.append(a);
    }
    if (cafe.instagram) {
      const handle = cafe.instagram.replace(/^@/, '');
      const a = el('a', null, `@${handle}`);
      a.href = `https://instagram.com/${encodeURIComponent(handle)}`;
      a.target = '_blank';
      a.rel = 'noopener';
      links.append(a);
    }
    if (links.children.length) footer.append(links);
    footer.append(el('p', 'footer-note', 'Fiyatlarımıza KDV dahildir.'));
  }

  function scrollToSection(id) {
    const target = document.getElementById(id);
    if (!target) return;
    const y = target.getBoundingClientRect().top + window.scrollY - toolbar.offsetHeight - 8;
    window.scrollTo({ top: y, behavior: 'smooth' });
  }

  // Kaydırırken aktif kategoriyi vurgula
  let pinned = null; // dokunulan kategori, kaydırma bitene kadar seçili kalır
  let pinnedUntil = 0;

  function updateActiveChip() {
    const offset = toolbar.offsetHeight + 24;
    const visible = sections.filter((s) => !s.classList.contains('hidden'));
    let active = null;
    for (const s of visible) {
      if (s.getBoundingClientRect().top - offset <= 0) active = s;
      else break;
    }
    // Sayfanın sonuna gelindiyse son kategori seçili olsun (kısa son bölümler üste çıkamaz).
    if (visible.length && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      active = visible[visible.length - 1];
    }
    if (pinned && Date.now() < pinnedUntil) active = pinned;
    if (!active) active = visible[0] || null;

    nav.querySelectorAll('.chip').forEach((chip) => {
      const isActive = active && chip.getAttribute('href') === `#${active.id}`;
      if (isActive && !chip.classList.contains('active')) {
        const left = chip.offsetLeft - (nav.clientWidth - chip.offsetWidth) / 2;
        nav.scrollTo({ left, behavior: 'smooth' });
      }
      chip.classList.toggle('active', Boolean(isActive));
    });
  }

  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      updateActiveChip();
      ticking = false;
    });
  }, { passive: true });

  // Arama
  $('#search').addEventListener('input', (e) => {
    const q = lower(e.target.value.trim());
    let anyVisible = false;
    sections.forEach((section) => {
      let visibleInSection = 0;
      section.querySelectorAll('.item').forEach((li) => {
        const match = !q || li.dataset.search.includes(q);
        li.classList.toggle('hidden', !match);
        if (match) visibleInSection++;
      });
      section.classList.toggle('hidden', visibleInSection === 0);
      const chip = nav.querySelector(`a[href="#${section.id}"]`);
      if (chip) chip.classList.toggle('hidden', visibleInSection === 0);
      if (visibleInSection) anyVisible = true;
    });
    const noResults = main.querySelector('.no-results');
    if (noResults) noResults.classList.toggle('hidden', anyVisible);
    updateActiveChip();
  });

  load();
})();
