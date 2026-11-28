// "Organizasyon için teklif al" butonu ve formu.
import { el } from './dom.js';

// Sunucudaki liste ile aynı sırada olmalı (netlify/lib/requests.mjs — testle korunur).
const ORG_TYPES = ['Düğün', 'Nişan', 'Söz', 'Kına', 'Asker eğlencesi', 'Doğum günü', 'Şirket etkinliği', 'Diğer'];

const istanbulToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

function normalizePhone(input) {
  let d = String(input || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('90')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 && /^[23458]/.test(d) ? `+90${d}` : null;
}

const legalName = () => {
  const cafe = window.BARLAS_CAFE || {};
  return cafe.legalName || cafe.name || 'Barlas';
};

function field(label, control, hint) {
  const wrap = el('label', 'rf-field');
  wrap.append(el('span', 'rf-label', label), control);
  if (hint) wrap.append(el('span', 'rf-hint', hint));
  return wrap;
}

function input(attrs) {
  const i = document.createElement(attrs.tag || 'input');
  for (const [k, v] of Object.entries(attrs)) if (k !== 'tag') i.setAttribute(k, v);
  return i;
}

function buildDialog() {
  const dialog = el('dialog', 'rf-dialog');
  dialog.setAttribute('aria-labelledby', 'rf-title');

  const form = el('form', 'rf-form form');
  form.noValidate = true;

  const close = el('button', 'icon-btn rf-close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', 'Kapat');
  close.addEventListener('click', () => dialog.close());

  const head = el('div', 'rf-head');
  const title = el('h2', 'rf-title', 'Organizasyon Teklifi');
  title.id = 'rf-title';
  head.append(title, close);

  const intro = el('p', 'rf-intro', 'Bilgilerinizi bırakın, sizi arayıp teklifimizi iletelim.');

  // Tür seçimi
  const types = el('fieldset', 'rf-types');
  types.append(el('legend', 'rf-label', 'Organizasyon türü'));
  const chips = el('div', 'rf-chips');
  for (const t of ORG_TYPES) {
    const lab = el('label', 'rf-chip');
    const r = input({ type: 'radio', name: 'type', value: t });
    lab.append(r, el('span', null, t));
    chips.append(lab);
  }
  types.append(chips);
  const other = input({ type: 'text', name: 'typeOther', maxlength: '80', placeholder: 'Organizasyon türünü yazın' });
  const otherWrap = field('Diğer', other);
  otherWrap.hidden = true;
  chips.addEventListener('change', () => {
    const isOther = form.elements.type.value === 'Diğer';
    otherWrap.hidden = !isOther;
    if (isOther) other.focus();
  });

  const date = input({ type: 'date', name: 'date', required: '' });
  const duration = input({ type: 'text', name: 'duration', maxlength: '60', placeholder: 'ör. 4 saat ya da 20:00–00:00' });
  const name = input({ type: 'text', name: 'name', maxlength: '80', autocomplete: 'name', placeholder: 'İsteğe bağlı' });
  const phone = input({ type: 'tel', name: 'phone', inputmode: 'tel', autocomplete: 'tel', placeholder: '05xx xxx xx xx' });
  const note = input({ tag: 'textarea', name: 'note', rows: '3', maxlength: '500', placeholder: 'Kişi sayısı, özel istekler… (isteğe bağlı)' });

  // Botlar için görünmez alan
  const trap = input({ type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
  const trapWrap = el('div', 'rf-trap');
  trapWrap.append(trap);

  const consent = input({ type: 'checkbox', name: 'consent' });
  const consentLabel = el('label', 'rf-consent');
  consentLabel.append(consent, el('span', null, 'Bilgilendirme metnini okudum, bilgilerimin teklif için kullanılmasını onaylıyorum.'));
  const notice = el('details', 'rf-notice');
  const noticeText = el('p');
  notice.append(el('summary', null, 'Bilgilendirme metni'), noticeText);

  const error = el('p', 'rf-error');
  error.setAttribute('role', 'alert');
  const submit = el('button', 'btn primary rf-submit', 'Gönder');
  submit.type = 'submit';

  const row = el('div', 'rf-row');
  row.append(field('Tarih', date), field('Süre', duration));

  form.append(
    head, intro, types, otherWrap, row,
    field('Telefon', phone), field('Adınız', name), field('Not', note),
    trapWrap, notice, consentLabel, error, submit,
  );

  const done = el('div', 'rf-done');
  done.hidden = true;
  const doneClose = el('button', 'btn primary', 'Kapat');
  doneClose.type = 'button';
  doneClose.addEventListener('click', () => dialog.close());
  done.append(
    el('h2', 'rf-title', 'Talebiniz alındı'),
    el('p', null, 'En kısa sürede sizi arayacağız. Teşekkür ederiz!'),
    doneClose,
  );

  dialog.append(form, done);

  function fail(message, focusEl) {
    error.textContent = message;
    if (focusEl) {
      focusEl.classList.add('invalid');
      focusEl.focus();
    }
    return false;
  }

  function check() {
    form.querySelectorAll('.invalid').forEach((x) => x.classList.remove('invalid'));
    error.textContent = '';
    const type = form.elements.type.value;
    if (!type) return fail('Lütfen organizasyon türünü seçin', chips.querySelector('input'));
    if (type === 'Diğer' && !other.value.trim()) return fail('Lütfen organizasyon türünü yazın', other);
    if (!date.value) return fail('Lütfen organizasyon tarihini seçin', date);
    if (date.value < istanbulToday()) return fail('Geçmiş bir tarih seçilemez', date);
    if (!duration.value.trim()) return fail('Lütfen organizasyonun süresini yazın', duration);
    if (!normalizePhone(phone.value)) return fail('Geçerli bir telefon numarası girin', phone);
    if (!consent.checked) return fail('Devam etmek için bilgilendirme metnini onaylayın', consent);
    return true;
  }

  // Kullanıcı hatalı alanı düzeltince işaret ve mesaj hemen kalksın.
  const clearMark = (e) => {
    if (!e.target.classList.contains('invalid')) return;
    form.querySelectorAll('.invalid').forEach((x) => x.classList.remove('invalid'));
    error.textContent = '';
  };
  form.addEventListener('input', clearMark);
  form.addEventListener('change', clearMark);

  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending || !check()) return;
    sending = true;
    submit.disabled = true;
    submit.textContent = 'Gönderiliyor…';
    try {
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: form.elements.type.value,
          typeOther: other.value,
          date: date.value,
          duration: duration.value,
          name: name.value,
          phone: phone.value,
          note: note.value,
          consent: consent.checked,
          website: trap.value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        fail(data.error || 'Gönderilemedi, lütfen tekrar deneyin.');
        return;
      }
      form.hidden = true;
      done.hidden = false;
      doneClose.focus();
    } catch {
      fail('Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.');
    } finally {
      sending = false;
      submit.disabled = false;
      submit.textContent = 'Gönder';
    }
  });

  // Arka plana dokununca kapat
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('rf-open');
    if (!done.hidden) {
      form.reset();
      otherWrap.hidden = true;
      form.hidden = false;
      done.hidden = true;
    }
  });

  const show = () => {
    date.min = istanbulToday();
    noticeText.textContent = `${legalName()}, bu formda paylaştığınız ad, telefon ve organizasyon bilgilerini yalnızca teklif vermek amacıyla sizinle iletişime geçmek için işler. Bilgileriniz üçüncü kişilerle paylaşılmaz ve siz ya da işletme silene kadar saklanır. KVKK kapsamındaki haklarınız için işletmeyle iletişime geçebilirsiniz.`;
    document.documentElement.classList.add('rf-open');
    dialog.showModal();
  };
  return { dialog, show };
}

const { dialog, show } = buildDialog();
document.body.append(dialog);

function openButton(cls) {
  const b = el('button', cls, 'Organizasyon için teklif al');
  b.type = 'button';
  b.addEventListener('click', show);
  return b;
}

document.getElementById('floating-actions').append(openButton('btn primary rf-fab'));
document.getElementById('cafeHours').after(openButton('btn ghost rf-hero-btn'));
