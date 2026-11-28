// Fotoğrafı tarayıcıda küçültüp sunucuya yükler.
import { api, el, setStatus } from './core.js';

const UNREADABLE = 'Bu fotoğraf okunamadı. JPG veya PNG deneyin.';

async function decode(file) {
  if (window.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { /* <img> ile dene */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error(UNREADABLE);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Uzun kenarı en fazla maxSide piksel olacak şekilde küçültür; WebP (desteklenmezse JPEG) döner.
export async function resizeImage(file, maxSide = 1200, quality = 0.82) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error(UNREADABLE);
  const src = await decode(file);
  const w = src.width;
  const h = src.height;
  if (!w || !h) throw new Error(UNREADABLE);
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
  if (src.close) src.close();

  let blob = await toBlob(canvas, 'image/webp', quality);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
  if (!blob) throw new Error(UNREADABLE);
  return blob;
}

export async function uploadImage(file) {
  const blob = await resizeImage(file);
  const data = await api('POST', '/api/image', null, { raw: blob, contentType: blob.type });
  return data.id;
}

// Ürün satırındaki fotoğraf hücresi: yoksa "+ Foto", varsa küçük önizleme
// (dokununca değiştir) ve köşede kaldır (✕) düğmesi.
export function photoCell(item, onChange) {
  const cell = el('div', { class: 'photo-cell' });
  const input = el('input', {
    type: 'file',
    accept: 'image/*',
    hidden: true,
    onchange: async () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      cell.classList.add('busy');
      cell.setAttribute('aria-busy', 'true');
      cell.replaceChildren(input, el('span', { class: 'photo-busy', text: 'Yükleniyor…' }));
      try {
        item.image = await uploadImage(file);
        onChange();
      } catch (err) {
        if (err.message !== 'unauthorized') setStatus(err.message, 'error');
      } finally {
        cell.classList.remove('busy');
        cell.removeAttribute('aria-busy');
        render();
      }
    },
  });
  const pick = () => input.click();

  function render() {
    const children = [input];
    if (item.image) {
      children.push(
        el('button', { type: 'button', class: 'photo-thumb', title: 'Fotoğrafı değiştir', 'aria-label': 'Fotoğrafı değiştir', onclick: pick }, [
          el('img', {
            src: `/img/${item.image}`,
            alt: '',
            width: 48,
            height: 48,
            loading: 'lazy',
            // Depoda bulunamayan fotoğraf: kırık ikon yerine açık bir işaret göster.
            onerror: (e) => {
              const btn = e.target.parentElement;
              btn.classList.add('missing');
              btn.title = 'Fotoğraf bulunamadı — yenisini seçmek için dokunun';
              e.target.replaceWith(el('span', { text: '!' }));
            },
          }),
        ]),
        el('button', {
          type: 'button',
          class: 'photo-remove',
          title: 'Fotoğrafı kaldır',
          'aria-label': 'Fotoğrafı kaldır',
          text: '✕',
          onclick: () => { item.image = ''; onChange(); render(); },
        }),
      );
    } else {
      children.push(el('button', { type: 'button', class: 'photo-add', text: '+ Foto', title: 'Fotoğraf ekle', onclick: pick }));
    }
    cell.replaceChildren(...children);
  }

  render();
  return cell;
}
