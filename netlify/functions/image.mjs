import crypto from 'node:crypto';
import { store } from '../lib/store.mjs';
import { json, isAuthed } from '../lib/auth.mjs';
import { isImageId } from '../lib/images.mjs';

const MAX_BYTES = 1_500_000;
const TYPES = new Set(['image/jpeg', 'image/webp', 'image/png']);

// POST /api/image  (giriş gerekli) gövde = ham görsel → { id, url }
// GET  /img/:id    → görselin kendisi (uzun süre önbelleklenir; id içeriğe özgü, değişmez)
export default async (req, context) => {
  const st = store();

  if (req.method === 'GET') {
    const id = context?.params?.id;
    if (!isImageId(id)) return new Response('Bulunamadı', { status: 404 });
    const found = await st.getWithMetadata(`img/${id}`, { type: 'arrayBuffer' });
    if (!found) return new Response('Bulunamadı', { status: 404 });
    return new Response(found.data, {
      status: 200,
      headers: {
        'Content-Type': found.metadata?.type || 'image/jpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  }

  if (req.method === 'POST') {
    if (!isAuthed(req)) return json(401, { error: 'Oturum geçersiz, tekrar giriş yapın' });
    const type = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!TYPES.has(type)) return json(415, { error: 'Yalnızca JPG, PNG veya WebP fotoğraf yüklenebilir' });

    const declared = Number(req.headers.get('content-length'));
    if (declared > MAX_BYTES) return json(413, { error: 'Fotoğraf çok büyük (en fazla 1,5 MB)' });
    const body = await req.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return json(413, { error: 'Fotoğraf çok büyük (en fazla 1,5 MB)' });
    if (body.byteLength === 0) return json(400, { error: 'Fotoğraf boş' });

    const id = crypto.randomBytes(12).toString('hex');
    await st.set(`img/${id}`, body, { metadata: { type, uploadedAt: new Date().toISOString() } });
    return json(201, { id, url: `/img/${id}` });
  }

  return json(405, { error: 'İzin verilmeyen yöntem' });
};

export const config = { path: ['/api/image', '/img/:id'] };
