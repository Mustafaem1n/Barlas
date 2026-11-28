// Palet kontrast kontrolü (WCAG): node scripts/contrast.mjs
// public/css/tokens.css içindeki renkleri okur; normal metin için ≥ 4.5 bekler.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/css/tokens.css', import.meta.url), 'utf8');
const vars = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const pairs = [
  ['text', 'bg'], ['text', 'surface'], ['muted', 'bg'], ['muted', 'surface'],
  ['accent', 'bg'], ['accent-soft', 'surface'], ['on-accent', 'accent'], ['danger', 'surface'],
];
let failed = false;
for (const [fg, bg] of pairs) {
  if (!vars[fg] || !vars[bg]) { console.log(`EKSİK  --${fg} / --${bg}`); failed = true; continue; }
  const r = ratio(vars[fg], vars[bg]);
  const ok = r >= 4.5;
  if (!ok) failed = true;
  console.log(`${ok ? 'OK   ' : 'DÜŞÜK'}  --${fg} on --${bg}: ${r.toFixed(2)}`);
}
process.exit(failed ? 1 : 0);
