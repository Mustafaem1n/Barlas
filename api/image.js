import handler from '../netlify/functions/image.mjs';
import { vercel } from './_vercel.js';

// /api/image (yükleme) ve /img/<id> → /api/image?id=<id> (vercel.json yönlendirmesi)
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler, {
  params: (url) => ({ id: url.searchParams.get('id') || (url.pathname.match(/^\/img\/([^/]+)$/) || [])[1] }),
});
