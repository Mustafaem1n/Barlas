// Netlify fonksiyonlarını Vercel'de çalıştıran ince köprü.
// Vercel, "_" ile başlayan dosyaları fonksiyon olarak yayınlamaz.

function clientIp(req) {
  const fwd = req.headers.get('x-forwarded-for') || '';
  return fwd.split(',')[0].trim() || req.headers.get('x-real-ip') || '';
}

export function vercel(handler, { params } = {}) {
  const run = (req) => handler(req, { params: params ? params(new URL(req.url)) : {}, ip: clientIp(req) });
  return { GET: run, POST: run, PUT: run, PATCH: run, DELETE: run };
}
