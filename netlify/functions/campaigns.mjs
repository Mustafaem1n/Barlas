import { listHandler } from '../lib/list-handler.mjs';
import { validateCampaigns } from '../lib/content.mjs';

// GET/PUT /api/campaigns — süresi geçen kampanyalar sitede otomatik görünmez.
export default listHandler({ key: 'campaigns', validate: validateCampaigns });

export const config = { path: '/api/campaigns' };
