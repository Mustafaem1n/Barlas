// Sitede "Şu an N masa boş" satırı. Özellik panelden kapalıysa ya da bir hata olursa satır hiç görünmez;
// menünün geri kalanı bundan etkilenmez.
const REFRESH_MS = 60 * 1000;
const line = document.getElementById('freeTables');

async function update() {
  try {
    const res = await fetch('/api/table', { cache: 'no-store' });
    const data = res.ok ? await res.json() : null;
    if (!data || !data.enabled || !Number.isFinite(data.free)) throw new Error('kapalı');
    line.textContent = data.free > 0 ? `Şu an ${data.free} masa boş` : 'Şu an boş masa yok';
    line.classList.toggle('full', data.free === 0);
    line.hidden = false;
  } catch {
    line.hidden = true;
  }
}

if (line && location.protocol.startsWith('http')) {
  update();
  setInterval(() => { if (document.visibilityState === 'visible') update(); }, REFRESH_MS);
}
