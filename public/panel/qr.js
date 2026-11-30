// Masa QR'ları: yazdırmaya uygun PNG üretir, tek tek ya da zip olarak indirir.
import { qrcode } from '/vendor/qrcode.mjs';
import { makeZip } from '/shared/zip.mjs';

const W = 1000;
const H = 1200;
const QR_SIZE = 760;

export const tableUrl = (token) => `${location.origin}/masa?t=${token}`;

// Zip içindeki dosya adı: bazı zip açıcılar Türkçe karakterli adlarda takıldığından sade harfler
// (görselin üzerindeki yazı yine Türkçe).
const FOLD = { ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U' };
export const fileName = (label) => `${label.replace(/[çÇğĞıİöÖşŞüÜ]/g, (c) => FOLD[c])}.png`;

// url → QR + altında masa adı ve "Sipariş vermek için okutun" yazılı PNG baytları.
export async function qrPng(url, label) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4; // QR'ın etrafında okunabilirlik için boş kenar (modül)
  const cell = Math.floor(QR_SIZE / (n + quiet * 2));
  const size = cell * (n + quiet * 2);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);

  const x0 = Math.round((W - size) / 2) + quiet * cell;
  const y0 = 80 + quiet * cell;
  c.fillStyle = '#000000';
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (qr.isDark(r, col)) c.fillRect(x0 + col * cell, y0 + r * cell, cell, cell);
    }
  }

  c.textAlign = 'center';
  c.fillStyle = '#14110f';
  c.font = 'bold 96px Inter, Arial, sans-serif';
  c.fillText(label, W / 2, 80 + size + 110);
  c.fillStyle = '#5a4a3a';
  c.font = '44px Inter, Arial, sans-serif';
  c.fillText('Sipariş vermek için okutun', W / 2, 80 + size + 185);

  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

export function downloadBytes(bytes, filename, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// tokens: { [masa]: { token, label } } → Barlas-masa-QR.zip
export async function downloadAllQr(tokens) {
  const files = [];
  for (const { token, label } of Object.values(tokens)) {
    files.push({ name: fileName(label), data: await qrPng(tableUrl(token), label) });
  }
  downloadBytes(makeZip(files), 'Barlas-masa-QR.zip', 'application/zip');
  return files.length;
}
