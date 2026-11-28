import { __setStore } from '../../netlify/lib/store.mjs';
import { createFakeStore } from './fake-store.mjs';
import { createToken } from '../../netlify/lib/auth.mjs';

// Her test için temiz sahte depo + admin kimlik bilgileri.
export function setup() {
  process.env.ADMIN_USER = 'test';
  process.env.ADMIN_PASSWORD = 'test';
  delete process.env.SESSION_SECRET;
  const fake = createFakeStore();
  __setStore(fake);
  return { fake, auth: { Authorization: `Bearer ${createToken('test')}` } };
}
