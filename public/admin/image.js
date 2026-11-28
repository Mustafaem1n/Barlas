// Fotoğrafı tarayıcıda küçültüp sunucuya yükler.
import { api, el, setStatus } from './core.js';
import { menuState } from './menu-state.js';

// Satırlar yükleme sürerken yeniden çizilebilir (sıralama, ekleme, silme). Yükleme durumu ve
// "son çizilen hücre" ürün nesnesine bağlı tutulur ki yükleme bitince doğru hücre güncellensin.
const uploading = new WeakSet();
const latestRender = new WeakMap();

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
    onchange: () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file || uploading.has(item)) return;
      uploading.add(item);
      render();
      const refresh = () => (latestRender.get(item) || render)();
      menuState.track(uploadImage(file)
        .then((id) => {
          item.image = id;
          onChange();
        })
        .catch((err) => {
          if (err.message !== 'unauthorized') setStatus(err.message, 'error');
        })
        .finally(() => {
          uploading.delete(item);
          refresh();
        }));
    },
  });
  const pick = () => input.click();

  function render() {
    const children = [input];
    const busy = uploading.has(item);
    cell.classList.toggle('busy', busy);
    if (busy) {
      cell.setAttribute('aria-busy', 'true');
      children.push(el('span', { class: 'photo-busy', text: 'Yükleniyor…' }));
    } else if (item.image) {
      cell.removeAttribute('aria-busy');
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
          onclick: () => {
            if (!confirm('Fotoğraf kaldırılsın mı?')) return;
            item.image = '';
            onChange();
            render();
          },
        }),
      );
    } else {
      cell.removeAttribute('aria-busy');
      children.push(el('button', { type: 'button', class: 'photo-add', text: '+ Foto', title: 'Fotoğraf ekle', onclick: pick }));
    }
    cell.replaceChildren(...children);
  }

  latestRender.set(item, render);
  render();
  return cell;
}
