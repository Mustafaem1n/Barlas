import handler from '../../netlify/functions/tabs.mjs';
import { vercel } from '../_vercel.js';

// /api/tabs/settings
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
