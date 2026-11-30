// @netlify/blobs Store'unun testlerde kullanılan kısmını taklit eden bellek içi depo.
export function createFakeStore() {
  const data = new Map(); // key → { value: string|ArrayBuffer, metadata }

  const decode = (entry, type) => {
    if (!entry) return null;
    const v = entry.value;
    if (type === 'json') return JSON.parse(typeof v === 'string' ? v : new TextDecoder().decode(v));
    if (type === 'arrayBuffer') return typeof v === 'string' ? new TextEncoder().encode(v).buffer : v;
    return typeof v === 'string' ? v : new TextDecoder().decode(v);
  };

  return {
    async get(key, opts = {}) {
      return decode(data.get(key), opts.type);
    },
    async getWithMetadata(key, opts = {}) {
      const entry = data.get(key);
      return entry ? { data: decode(entry, opts.type), metadata: entry.metadata } : null;
    },
    async getMetadata(key) {
      const entry = data.get(key);
      return entry ? { metadata: entry.metadata } : null;
    },
    async set(key, value, opts = {}) {
      const stored = typeof value === 'string' ? value
        : value instanceof ArrayBuffer ? value.slice(0)
        : ArrayBuffer.isView(value) ? value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)
        : String(value);
      data.set(key, { value: stored, metadata: opts.metadata || {} });
    },
    async setJSON(key, obj, opts = {}) {
      data.set(key, { value: JSON.stringify(obj), metadata: opts.metadata || {} });
    },
    async setIfAbsent(key, obj) {
      if (data.has(key)) return false;
      data.set(key, { value: JSON.stringify(obj), metadata: {} });
      return true;
    },
    async delete(key) {
      data.delete(key);
    },
    async list({ prefix = '' } = {}) {
      return { blobs: [...data.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
    },
    _keys() {
      return [...data.keys()];
    },
  };
}
