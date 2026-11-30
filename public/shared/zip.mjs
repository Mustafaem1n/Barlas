// Bağımlılıksız, sıkıştırmasız (STORE) zip yazıcı — panel QR PNG'lerini tek dosyada indirmek için.
// Dosya adları UTF-8 (Türkçe karakterler için bayrak 0x0800).

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// files: [{ name: string, data: Uint8Array }] → Uint8Array
export function makeZip(files) {
  const enc = new TextEncoder();
  const entries = files.map((f) => ({ name: enc.encode(f.name), data: f.data, crc: crc32(f.data) }));
  const localSize = entries.reduce((s, e) => s + 30 + e.name.length + e.data.length, 0);
  const centralSize = entries.reduce((s, e) => s + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const v = new DataView(out.buffer);
  let p = 0;

  // Ortak başlık alanları: sürüm, bayrak, yöntem (0 = STORE), saat/tarih (1980-01-01), crc, boyutlar, ad uzunluğu.
  const common = (e) => {
    v.setUint16(p, 20, true); v.setUint16(p + 2, 0x0800, true); v.setUint16(p + 4, 0, true);
    v.setUint16(p + 6, 0, true); v.setUint16(p + 8, 0x21, true);
    v.setUint32(p + 10, e.crc, true); v.setUint32(p + 14, e.data.length, true); v.setUint32(p + 18, e.data.length, true);
    v.setUint16(p + 22, e.name.length, true); v.setUint16(p + 24, 0, true);
    p += 26;
  };

  for (const e of entries) {
    e.offset = p;
    v.setUint32(p, 0x04034b50, true); p += 4;
    common(e);
    out.set(e.name, p); p += e.name.length;
    out.set(e.data, p); p += e.data.length;
  }

  const centralStart = p;
  for (const e of entries) {
    v.setUint32(p, 0x02014b50, true); v.setUint16(p + 4, 20, true); p += 6;
    common(e);
    v.setUint16(p, 0, true); v.setUint16(p + 2, 0, true); v.setUint16(p + 4, 0, true);
    v.setUint32(p + 6, 0, true); v.setUint32(p + 10, e.offset, true);
    p += 14;
    out.set(e.name, p); p += e.name.length;
  }

  v.setUint32(p, 0x06054b50, true);
  v.setUint16(p + 8, entries.length, true); v.setUint16(p + 10, entries.length, true);
  v.setUint32(p + 12, p - centralStart, true); v.setUint32(p + 16, centralStart, true);
  return out;
}
