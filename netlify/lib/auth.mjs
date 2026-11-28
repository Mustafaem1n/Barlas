import crypto from 'node:crypto';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 saat

export function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function credentials() {
  const user = process.env.ADMIN_USER;
  const pass = process.env.ADMIN_PASSWORD;
  return user && pass ? { user, pass } : null;
}

// Oturum anahtarı: SESSION_SECRET yoksa kullanıcı adı + şifreden türetilir,
// böylece şifre değişince eski oturumlar da geçersiz olur.
function secret() {
  const c = credentials();
  return process.env.SESSION_SECRET || `${c ? c.user : ''}:${c ? c.pass : ''}:barlas`;
}

function hmac(data) {
  return crypto.createHmac('sha256', secret()).update(data).digest('base64url');
}

export function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a ?? '')).digest();
  const hb = crypto.createHash('sha256').update(String(b ?? '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function createToken(user) {
  const body = Buffer.from(JSON.stringify({ u: user, exp: Date.now() + SESSION_TTL_MS })).toString('base64url');
  return `${body}.${hmac(body)}`;
}

export function isAuthed(req) {
  if (!credentials()) return false;
  const match = /^Bearer ([\w-]+)\.([\w-]+)$/.exec(req.headers.get('authorization') || '');
  if (!match) return false;
  const [, body, sig] = match;
  if (!safeEqual(sig, hmac(body))) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}
