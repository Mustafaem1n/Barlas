import handler from '../netlify/functions/events.mjs';
import { vercel } from './_vercel.js';

// /api/events
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
