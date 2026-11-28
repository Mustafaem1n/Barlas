// Kampanyalar sekmesi.
import { createListTab } from './list-editor.js';
import { istanbulToday, addDays, fmtDateTime } from './dates.js';

export const campaignsTab = createListTab({
  id: 'campaigns',
  label: 'Kampanyalar',
  endpoint: '/api/campaigns',
  idPrefix: 'kmp',
  addLabel: '+ Yeni kampanya',
  emptyText: 'Henüz kampanya yok. "+ Yeni kampanya" ile ekleyin.',
  hint: 'Kampanyalar sitenin girişinde yan yana kartlar olarak görünür. Bitiş zamanı gelince sitede otomatik görünmez olur.',
  sortable: true,
  newItem: () => ({ title: '', description: '', endDate: addDays(istanbulToday(), 7), endTime: '23:59' }),
  fields: [
    { key: 'title', label: 'Başlık', required: true, max: 80, placeholder: 'ör. Kahve + tatlı %20 indirim' },
    { key: 'description', label: 'Açıklama', type: 'textarea', max: 240, placeholder: 'İsteğe bağlı kısa açıklama' },
    { key: 'endDate', label: 'Bitiş tarihi', type: 'date', required: true },
    { key: 'endTime', label: 'Bitiş saati', type: 'time', hint: 'Boşsa gün sonu (23:59)' },
  ],
  statusOf: (c, now) => (c.endsAt && Date.parse(c.endsAt) > now
    ? { text: `Yayında · Bitiş: ${fmtDateTime(c.endsAt)}`, kind: 'live' }
    : { text: 'Süresi doldu · sitede görünmüyor', kind: 'past' }),
});
