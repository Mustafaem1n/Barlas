// Upstash Redis (REST) üzerinde, Netlify Blobs ile aynı arayüzü sunan veri deposu.
// Vercel'de Storage → Upstash Redis eklenince gelen ortam değişkenleriyle çalışır.
// Anahtarlar: "d:<anahtar>" veri, "m:<anahtar>" metadata (fotoğraf türü, yüklenme zamanı).

const escapeGlob = (s) => s.replace(/[*?[\]\\]/g, (c) => `\\${c}`);

export function createRedisStore({ url, token, fetch: fetchImpl = globalThis.fetch }) {
  const base = String(url).replace(/\/+$/, '');

  async function cmd(...args) {
    let res;
    try {
      res = await fetchImpl(base, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      });
    } catch (err) {
      throw new Error(`Veri deposu hatası: bağlanılamadı (${err.message})`);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(`Veri deposu hatası: ${data.error || res.status}`);
    return data.result;
  }

  // Değerler etiketli saklanır: "j:" JSON, "b:" base64 ikili veri.
  function decode(raw, type) {
    if (raw == null) return null;
    const tag = raw.slice(0, 2);
    const body = raw.slice(2);
    if (tag === 'b:') {
      const buf = Buffer.from(body, 'base64');
      if (type === 'arrayBuffer') return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      return buf.toString('utf8');
    }
    if (type === 'json') return JSON.parse(body);
    if (type === 'arrayBuffer') {
      const buf = Buffer.from(body, 'utf8');
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    }
    return body;
  }

  function encode(value) {
    if (typeof value === 'string') return `j:${JSON.stringify(value)}`;
    const bytes = value instanceof ArrayBuffer ? Buffer.from(value)
      : ArrayBuffer.isView(value) ? Buffer.from(value.buffer, value.byteOffset, value.byteLength)
      : Buffer.from(String(value));
    return `b:${bytes.toString('base64')}`;
  }

  return {
    async get(key, opts = {}) {
      return decode(await cmd('GET', `d:${key}`), opts.type);
    },
    async getWithMetadata(key, opts = {}) {
      const [raw, meta] = await cmd('MGET', `d:${key}`, `m:${key}`);
      if (raw == null) return null;
      return { data: decode(raw, opts.type), metadata: meta ? JSON.parse(meta) : {} };
    },
    async getMetadata(key) {
      const [raw, meta] = await cmd('MGET', `d:${key}`, `m:${key}`);
      if (raw == null) return null;
      return { metadata: meta ? JSON.parse(meta) : {} };
    },
    async set(key, value, opts = {}) {
      await cmd('SET', `d:${key}`, encode(value));
      if (opts.metadata) await cmd('SET', `m:${key}`, JSON.stringify(opts.metadata));
    },
    async setJSON(key, obj, opts = {}) {
      await cmd('SET', `d:${key}`, `j:${JSON.stringify(obj)}`);
      if (opts.metadata) await cmd('SET', `m:${key}`, JSON.stringify(opts.metadata));
    },
    // Anahtar yoksa yazar (Redis SET NX); yazıldıysa true. Aynı anda iki istekten yalnızca biri kazanır.
    async setIfAbsent(key, obj) {
      return (await cmd('SET', `d:${key}`, `j:${JSON.stringify(obj)}`, 'NX')) === 'OK';
    },
    async delete(key) {
      await cmd('DEL', `d:${key}`, `m:${key}`);
    },
    async list({ prefix = '' } = {}) {
      const keys = new Set();
      let cursor = '0';
      do {
        const [next, batch] = await cmd('SCAN', cursor, 'MATCH', `d:${escapeGlob(prefix)}*`, 'COUNT', 1000);
        for (const k of batch) keys.add(k.slice(2));
        cursor = String(next);
      } while (cursor !== '0');
      return { blobs: [...keys].sort().map((key) => ({ key })) };
    },
  };
}
