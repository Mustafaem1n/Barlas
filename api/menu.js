import handler from '../netlify/functions/menu.mjs';
import { vercel } from './_vercel.js';

// /api/menu
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
