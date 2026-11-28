import handler from '../netlify/functions/floorplan.mjs';
import { vercel } from './_vercel.js';

// /api/floorplan
export const { GET, POST, PUT, PATCH, DELETE } = vercel(handler);
