// Sitede "Paket sipariş" düğmesi. Özellik panelden kapalıysa ya da bir hata olursa düğme hiç görünmez;
// menünün geri kalanı bundan etkilenmez.
const link = document.getElementById('deliveryLink');

async function update() {
  try {
    const res = await fetch('/api/table?d=1', { cache: 'no-store' });
    const data = res.ok ? await res.json() : null;
    link.hidden = !data?.enabled;
  } catch {
    link.hidden = true;
  }
}

if (link && location.protocol.startsWith('http')) update();
