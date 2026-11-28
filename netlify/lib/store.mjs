import { getStore } from '@netlify/blobs';

let override = null;

// Tüm veriler tek bir Netlify Blobs deposunda ("barlas") tutulur.
export function store() {
  return override || getStore({ name: 'barlas', consistency: 'strong' });
}

// Yalnızca testler için: bellek içi sahte depo enjekte eder (null → gerçeğe döner).
export function __setStore(fake) {
  override = fake;
}
