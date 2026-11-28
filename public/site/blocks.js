// Sitede kampanya şeridi ve yaklaşan etkinlikler. Boşsa bölüm hiç görünmez.
import { el, fmtDate, dayBadge, photo } from './dom.js';

const EVENTS_VISIBLE = 6;

async function fetchItems(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

function heading(text) {
  return el('h2', 'block-title', text);
}

function renderCampaigns(items) {
  const section = document.getElementById('campaigns');
  if (!items.length) {
    section.hidden = true;
    section.replaceChildren();
    return;
  }
  const track = el('div', 'campaign-track');
  for (const c of items) {
    const card = el('article', 'campaign');
    if (c.image) {
      card.classList.add('has-photo');
      card.append(photo(c.image, 'campaign-photo', c.title, () => card.classList.remove('has-photo')));
    }
    const body = el('div', 'campaign-body');
    body.append(el('h3', 'campaign-title', c.title));
    if (c.description) body.append(el('p', 'campaign-desc', c.description));
    const until = c.endTime && c.endTime !== '23:59' ? `${fmtDate(c.endDate)} ${c.endTime}` : fmtDate(c.endDate);
    body.append(el('p', 'campaign-until', `Son gün: ${until}`));
    card.append(body);
    track.append(card);
  }
  section.replaceChildren(heading('Kampanyalar'), track);
  section.hidden = false;
}

function eventCard(e) {
  const card = el('article', 'event');
  const b = dayBadge(e.date);
  const badge = el('div', 'event-date');
  badge.append(el('span', 'event-day', b.day), el('span', 'event-month', b.month), el('span', 'event-weekday', b.weekday));
  const body = el('div', 'event-body');
  body.append(el('h3', 'event-title', e.title));
  body.append(el('p', 'event-time', e.endTime ? `${e.time} – ${e.endTime}` : `Başlangıç ${e.time}`));
  if (e.description) body.append(el('p', 'event-desc', e.description));
  card.append(badge, body);
  if (e.image) card.append(photo(e.image, 'event-photo', e.title));
  return card;
}

function renderEvents(items) {
  const section = document.getElementById('events');
  if (!items.length) {
    section.hidden = true;
    section.replaceChildren();
    return;
  }
  const list = el('div', 'event-list');
  items.forEach((e, i) => {
    const card = eventCard(e);
    if (i >= EVENTS_VISIBLE) card.hidden = true;
    list.append(card);
  });
  const children = [heading('Yaklaşan Etkinlikler'), list];
  if (items.length > EVENTS_VISIBLE) {
    const more = el('button', 'btn ghost more-events', `Tümünü göster (${items.length})`);
    more.type = 'button';
    more.addEventListener('click', () => {
      list.querySelectorAll('.event[hidden]').forEach((c) => { c.hidden = false; });
      more.remove();
    });
    children.push(more);
  }
  section.replaceChildren(...children);
  section.hidden = false;
}

const [campaigns, events] = await Promise.all([fetchItems('/api/campaigns'), fetchItems('/api/events')]);

// Sunucu süresi geçenleri zaten göndermez; sayfa uzun süre açık kalırsa da süresi dolan
// kampanya/etkinlik yenilemeden kalksın diye burada da süzülür.
const active = (list) => list.filter((it) => Date.parse(it.endsAt) > Date.now());
const key = (list) => list.map((it) => it.id).join(',');
let shownC = null;
let shownE = null;

function refresh() {
  const c = active(campaigns);
  const e = active(events);
  if (key(c) !== shownC) { renderCampaigns(c); shownC = key(c); }
  if (key(e) !== shownE) { renderEvents(e); shownE = key(e); }
}

refresh();
setInterval(refresh, 30 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});
