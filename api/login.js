import handler from '../netlify/functions/login.mjs';
import { vercel } from './_vercel.js';

// /api/login
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
