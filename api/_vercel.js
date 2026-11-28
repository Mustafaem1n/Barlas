// Netlify fonksiyonlarını Vercel'de çalıştıran ince köprü.
// Vercel, "_" ile başlayan dosyaları fonksiyon olarak yayınlamaz.

function clientIp(req) {
  const fwd = req.headers.get('x-forwarded-for') || '';
  return fwd.split(',')[0].trim() || req.headers.get('x-real-ip') || '';
}

export function vercel(handler, { params } = {}) {
  const run = async (req) => {
    try {
      return await handler(req, { params: params ? params(new URL(req.url)) : {}, ip: clientIp(req) });
    } catch (err) {
      // Beklenmeyen hata: panel anlaşılır mesaj gösterebilsin diye JSON dön.
      console.error(err);
      return new Response(JSON.stringify({ error: err.message || 'Sunucu hatası' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
  };
  return { GET: run, POST: run, PUT: run, PATCH: run, DELETE: run };
}
