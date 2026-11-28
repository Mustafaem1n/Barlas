import handler from '../netlify/functions/requests.mjs';
import { vercel } from './_vercel.js';

// /api/requests
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
