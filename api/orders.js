import handler from '../netlify/functions/orders.mjs';
import { vercel } from './_vercel.js';

// /api/orders (girişli: masa istekleri, özellik ayarları, masa QR kodları)
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
