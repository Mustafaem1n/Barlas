import { json, credentials, safeEqual, createToken, isAuthed } from '../lib/auth.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// POST /api/login   { username, password } → { token }
// GET  /api/login   → oturum hâlâ geçerli mi (200 / 401)
export default async (req) => {
  if (req.method === 'GET') {
    return isAuthed(req) ? json(200, { ok: true }) : json(401, { error: 'Giriş yapılmamış' });
  }
  if (req.method !== 'POST') return json(405, { error: 'İzin verilmeyen yöntem' });

  const creds = credentials();
  if (!creds) {
    return json(500, { error: 'Netlify ayarlarında ADMIN_USER ve ADMIN_PASSWORD tanımlı değil' });
  }

  let body = {};
  try {
    body = await req.json();
  } catch { /* boş gövde */ }

  const userOk = safeEqual(body.username, creds.user);
  const passOk = safeEqual(body.password, creds.pass);
  if (!(userOk && passOk)) {
    await sleep(1000); // kaba kuvvet denemelerini yavaşlatır
    return json(401, { error: 'Kullanıcı adı veya şifre hatalı' });
  }

  return json(200, { token: createToken(creds.user) });
};

export const config = { path: '/api/login' };
