import { listHandler } from '../lib/list-handler.mjs';
import { validateEvents } from '../lib/content.mjs';

// GET/PUT /api/events — bitmiş etkinlikler sitede otomatik görünmez.
export default listHandler({ key: 'events', validate: validateEvents });

export const config = { path: '/api/events' };
