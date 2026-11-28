// Kampanya/etkinlik gibi kart listeleri için ortak sekme. Her kart ayrı kaydedilir;
// diğer kartlardaki kaydedilmemiş düzenlemeler korunur.
import { api, el, iconBtn, setStatus, waitUploads } from './core.js';
import { photoCell } from './image.js';

const copy = (o) => JSON.parse(JSON.stringify(o));
const newId = (prefix) => `${prefix}-${Math.random().toString(16).slice(2, 10)}`;

// opts: { id, label, endpoint, idPrefix, addLabel, emptyText, hint, newItem(), fields, statusOf(item, now), sortable }
// field: { key, label, type: 'text'|'textarea'|'date'|'time', required?, placeholder?, max?, hint? }
export function createListTab(opts) {
  let saved = []; // sunucudaki son hâl
  let drafts = []; // { data, dirty, isNew, error }
  let loaded = false;
  let busy = false;
  let listEl;

  function rebuild() {
    const fresh = drafts.filter((d) => d.isNew);
    const byId = new Map(drafts.filter((d) => !d.isNew).map((d) => [d.data.id, d]));
    drafts = [
      ...fresh,
      ...saved.map((it) => {
        const old = byId.get(it.id);
        return old && old.dirty ? old : { data: copy(it), dirty: false, isNew: false, error: '' };
      }),
    ];
  }

  async function load() {
    try {
      const data = await api('GET', opts.endpoint);
      saved = data.items || [];
      loaded = true;
      rebuild();
      render();
    } catch (err) {
      if (err.message !== 'unauthorized') setStatus(err.message, 'error');
    }
  }

  async function put(items, draft) {
    busy = true;
    render();
    try {
      await waitUploads();
      const data = await api('PUT', opts.endpoint, { items });
      saved = data.items || [];
      if (draft) {
        draft.isNew = false;
        draft.dirty = false;
        draft.error = '';
      }
      rebuild();
      setStatus('Kaydedildi ✓ Sitede güncellendi', 'ok');
      return true;
    } catch (err) {
      if (err.message !== 'unauthorized') {
        if (draft) draft.error = err.message;
        else setStatus(err.message, 'error');
      }
      return false;
    } finally {
      busy = false;
      render();
    }
  }

  function saveDraft(d) {
    const missing = opts.fields.find((f) => f.required && !String(d.data[f.key] || '').trim());
    if (missing) {
      d.error = `${missing.label} boş olamaz`;
      render();
      return;
    }
    // Yalnızca bu kartı sunucudaki listeye uygula; yeni kart başa eklenir.
    const items = d.isNew
      ? [d.data, ...saved]
      : saved.map((it) => (it.id === d.data.id ? d.data : it));
    put(items, d);
  }

  function remove(d) {
    const name = d.data.title || 'Bu kayıt';
    if (!confirm(`"${name}" silinsin mi?`)) return;
    if (d.isNew) {
      drafts = drafts.filter((x) => x !== d);
      render();
      return;
    }
    drafts = drafts.filter((x) => x !== d);
    put(saved.filter((it) => it.id !== d.data.id));
  }

  function revert(d) {
    if (d.isNew) {
      drafts = drafts.filter((x) => x !== d);
    } else {
      d.data = copy(saved.find((it) => it.id === d.data.id));
      d.dirty = false;
      d.error = '';
    }
    render();
  }

  function move(d, delta) {
    const i = saved.findIndex((it) => it.id === d.data.id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= saved.length) return;
    const items = saved.slice();
    [items[i], items[j]] = [items[j], items[i]];
    put(items);
  }

  function markDirty(d, card) {
    d.dirty = true;
    d.error = '';
    card.querySelector('.lc-save').disabled = busy;
    card.querySelector('.lc-revert').hidden = false;
    card.querySelector('.lc-error').textContent = '';
    card.classList.add('dirty');
  }

  function control(f, d, card) {
    const common = {
      class: `lc-${f.key}`,
      value: d.data[f.key] || '',
      placeholder: f.placeholder || '',
      oninput: (e) => { d.data[f.key] = e.target.value; markDirty(d, card); },
    };
    if (f.type === 'textarea') return el('textarea', { ...common, rows: 2, maxLength: f.max || 300 });
    return el('input', { ...common, type: f.type || 'text', maxLength: f.max || 120 });
  }

  function card(d, index) {
    const status = d.isNew
      ? { text: 'Henüz kaydedilmedi', kind: 'new' }
      : opts.statusOf(saved.find((it) => it.id === d.data.id) || d.data, Date.now());
    const c = el('article', { class: `panel lcard${d.dirty ? ' dirty' : ''}` });
    const savedIndex = saved.findIndex((it) => it.id === d.data.id);

    const head = el('div', { class: 'lc-head' }, [
      el('span', { class: `lc-status ${status.kind}`, text: status.text }),
      opts.sortable && !d.isNew
        ? el('div', { class: 'lc-order' }, [
          iconBtn('↑', 'Yukarı taşı', () => move(d, -1), busy || savedIndex <= 0),
          iconBtn('↓', 'Aşağı taşı', () => move(d, 1), busy || savedIndex === saved.length - 1),
        ])
        : null,
    ]);

    const fields = el('div', { class: 'lc-fields' }, opts.fields.map((f) =>
      el('label', { class: `field lc-field lc-f-${f.type || 'text'}` }, [
        el('span', { text: f.required ? `${f.label} *` : f.label }),
        control(f, d, c),
        f.hint ? el('small', { class: 'lc-hint', text: f.hint }) : null,
      ])));

    const photo = el('div', { class: 'lc-photo' }, [
      photoCell(d.data, () => markDirty(d, c)),
      el('span', { class: 'lc-photo-label', text: 'Görsel (isteğe bağlı)' }),
    ]);

    const actions = el('div', { class: 'lc-actions' }, [
      el('button', {
        type: 'button',
        class: 'btn primary lc-save',
        text: busy ? 'Kaydediliyor…' : 'Kaydet',
        disabled: busy || !d.dirty,
        onclick: () => saveDraft(d),
      }),
      el('button', {
        type: 'button',
        class: 'btn ghost lc-revert',
        text: 'Vazgeç',
        hidden: !d.dirty && !d.isNew,
        disabled: busy,
        onclick: () => revert(d),
      }),
      el('span', { class: 'lc-error', role: 'alert', text: d.error || '' }),
      el('button', { type: 'button', class: 'btn ghost danger lc-delete', text: 'Sil', disabled: busy, onclick: () => remove(d) }),
    ]);

    c.append(head, el('div', { class: 'lc-body' }, [photo, fields]), actions);
    c.dataset.index = String(index);
    return c;
  }

  function render() {
    if (!listEl) return;
    if (!loaded) {
      listEl.replaceChildren(el('p', { class: 'hint', text: 'Yükleniyor…' }));
      return;
    }
    listEl.replaceChildren(...(drafts.length
      ? drafts.map(card)
      : [el('p', { class: 'lc-empty', text: opts.emptyText })]));
  }

  return {
    id: opts.id,
    label: opts.label,
    mount(container) {
      listEl = el('div', { class: 'lc-list' });
      container.append(
        el('div', { class: 'lc-top' }, [
          el('p', { class: 'hint', text: opts.hint }),
          el('button', {
            type: 'button',
            class: 'btn primary',
            text: opts.addLabel,
            onclick: () => {
              drafts.unshift({ data: { id: newId(opts.idPrefix), image: '', ...opts.newItem() }, dirty: true, isNew: true, error: '' });
              render();
              const first = listEl.querySelector('.lcard input, .lcard textarea');
              if (first) first.focus();
            },
          }),
        ]),
        listEl,
      );
      render();
    },
    onShow() {
      if (!loaded) load();
      else render(); // durum etiketleri (süresi doldu vb.) güncellensin
    },
    isDirty: () => drafts.some((d) => d.dirty),
  };
}
