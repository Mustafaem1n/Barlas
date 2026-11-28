import handler from '../netlify/functions/campaigns.mjs';
import { vercel } from './_vercel.js';

// /api/campaigns
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
