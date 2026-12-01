// Ödenenler: seçilen iş gününde kapanan masalar, günün toplamı, geri al.
import { api, el, setStatus } from './core.js';
import { lineName, groupLines } from '../shared/tabs-logic.mjs';

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fmtKurus = (k) => money.format(k / 100);
const fmtTime = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long', weekday: 'long' });

// "5 masa kapandı · 2 paket teslim edildi"
function countText(items) {
  const paket = items.filter((r) => r.delivery).length;
  const masa = items.length - paket;
  return paket ? `${masa} masa kapandı · ${paket} paket teslim edildi` : `${masa} masa kapandı`;
}

let selected = null; // görünüme geri dönülünce seçili gün korunsun
let lastToday = null;

export function renderPaidView(container, { today, onBack, onReopen, waitQueue }) {
  if (!selected || lastToday !== today) selected = today; // gün döndüyse yeni güne geç
  lastToday = today;
  const dateInput = el('input', { type: 'date', value: selected, max: today, 'aria-label': 'Gün' });
  const summary = el('div', { class: 'pd-summary' });
  const list = el('div', { class: 'pd-list' });

  async function load() {
    selected = dateInput.value || today;
    summary.replaceChildren(el('p', { class: 'hint', text: 'Yükleniyor…' }));
    list.replaceChildren();
    try {
      await waitQueue(); // az önce kapatılan masa da listede olsun
      const data = await api('GET', `/api/tabs/paid?day=${encodeURIComponent(selected)}`);
      summary.replaceChildren(
        el('span', { class: 'pd-day', text: `${dayFmt.format(new Date(`${data.day}T00:00:00Z`))}${data.day === today ? ' (bugün)' : ''}` }),
        el('strong', { class: 'pd-total', text: fmtKurus(data.total) }),
        el('span', { class: 'pd-count', text: countText(data.items) }),
      );
      list.replaceChildren(...(data.items.length
        ? data.items.map((r) => el('article', { class: 'panel pd-card' }, [
          el('div', { class: 'pd-head' }, [
            el('h3', { text: r.label }),
            el('strong', { text: fmtKurus(r.total) }),
          ]),
          el('p', { class: 'pd-time', text: `${fmtTime.format(new Date(r.openedAt))} – ${fmtTime.format(new Date(r.closedAt))}` }),
          el('p', { class: 'pd-lines', text: groupLines(r.lines).map((l) => `${l.qty} × ${lineName(l)}`).join(', ') }),
          r.delivery ? null : el('button', {
            type: 'button',
            class: 'btn ghost',
            text: 'Geri al',
            onclick: () => {
              if (!confirm(`${r.label} yeniden açılsın mı? Bu kayıt ödenenlerden çıkar.`)) return;
              onReopen(r);
            },
          }),
        ]))
        : [el('p', { class: 'lc-empty', text: 'Bu gün kapanan masa yok.' })]));
    } catch (err) {
      if (err.message !== 'unauthorized') setStatus(err.message, 'error');
    }
  }

  dateInput.addEventListener('change', load);
  container.replaceChildren(
    el('div', { class: 'ad-head' }, [
      el('button', { type: 'button', class: 'btn ghost', text: '← Masalar', onclick: onBack }),
      el('h2', { class: 'ad-title', text: 'Ödenenler' }),
    ]),
    el('div', { class: 'pd-controls form' }, [
      dateInput,
      el('button', { type: 'button', class: 'btn', text: 'Bugün', onclick: () => { dateInput.value = today; load(); } }),
    ]),
    el('p', { class: 'hint', text: 'Gün sabah 05:00\'te değişir; gece yarısından sonra kapanan masalar önceki güne yazılır.' }),
    el('div', { class: 'panel pd-summary-box' }, [summary]),
    list,
  );
  load();
}
