import handler from '../../netlify/functions/tabs.mjs';
import { vercel } from '../_vercel.js';

// /api/tabs/paid
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
