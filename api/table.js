import handler from '../netlify/functions/table.mjs';
import { vercel } from './_vercel.js';

// /api/table (herkese açık: boş masa, masa QR'ı ile sipariş)
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
