import { getStore } from '@netlify/blobs';
import { createRedisStore } from './redis-store.mjs';

let override = null;
let redis = null;

// Veri deposu seçimi:
// - Vercel: Storage → Upstash Redis eklenince gelen ortam değişkenleri varsa Redis kullanılır.
// - Netlify: aksi hâlde Netlify Blobs ("barlas" deposu).
export function store() {
  if (override) return override;
  const env = process.env;
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    if (!redis || redis.url !== url) redis = { url, st: createRedisStore({ url, token, fetch: (...a) => globalThis.fetch(...a) }) };
    return redis.st;
  }
  if (env.VERCEL) {
    throw new Error('Veri deposu bağlı değil: Vercel\'de Storage → Upstash Redis ekleyip projeye bağlayın, sonra Redeploy yapın');
  }
  return getStore({ name: 'barlas', consistency: 'strong' });
}

// Yalnızca testler için: bellek içi sahte depo enjekte eder (null → gerçeğe döner).
export function __setStore(fake) {
  override = fake;
}
