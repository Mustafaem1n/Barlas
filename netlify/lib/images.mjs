// Ürün/kampanya görselleri Blobs'ta `img/<id>` anahtarında durur. id = 24 küçük hex karakter.
export function isImageId(v) {
  return typeof v === 'string' && /^[a-f0-9]{24}$/.test(v);
}
