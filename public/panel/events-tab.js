// Etkinlikler sekmesi (canlı müzik takvimi).
import { createListTab } from './list-editor.js';
import { istanbulToday, fmtDay } from './dates.js';

export const eventsTab = createListTab({
  id: 'events',
  label: 'Etkinlikler',
  endpoint: '/api/events',
  idPrefix: 'etk',
  addLabel: '+ Yeni etkinlik',
  emptyText: 'Henüz etkinlik yok. "+ Yeni etkinlik" ile ekleyin.',
  hint: 'Yaklaşan etkinlikler sitede tarih sırasıyla listelenir. Bitince sitede otomatik görünmez olur.',
  sortable: false,
  newItem: () => ({ title: '', description: '', date: istanbulToday(), time: '21:00', endTime: '' }),
  fields: [
    { key: 'title', label: 'Başlık', required: true, max: 100, placeholder: 'ör. Cuma akşamı: Türkü gecesi' },
    { key: 'date', label: 'Tarih', type: 'date', required: true },
    { key: 'time', label: 'Başlangıç saati', type: 'time', required: true },
    { key: 'endTime', label: 'Bitiş saati', type: 'time', hint: 'Boş bırakılırsa ertesi sabah 05:00\'e kadar görünür' },
    { key: 'description', label: 'Açıklama', type: 'textarea', max: 300, placeholder: 'İsteğe bağlı' },
  ],
  statusOf: (e, now) => (e.endsAt && Date.parse(e.endsAt) > now
    ? { text: `Yaklaşan · ${fmtDay(e.date)}`, kind: 'live' }
    : { text: 'Geçti · sitede görünmüyor', kind: 'past' }),
});
