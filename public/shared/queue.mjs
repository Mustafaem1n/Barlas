// Sıralı işlem kuyruğu: işlemler tek tek gönderilir (sunucuda oku-değiştir-yaz çakışmasın).
// Hata olursa durur ve işlemi kaybetmeden bekler; retry()/resume() ile kaldığı yerden devam eder.
export function createQueue({ send, onState = () => {}, onError = () => {}, onPause = () => {} }) {
  const items = [];
  let running = false;
  let stopped = false;

  async function run() {
    if (running || stopped) return;
    running = true;
    while (items.length && !stopped) {
      try {
        const state = await send(items[0]);
        items.shift();
        onError(null);
        onState(state, items.length);
      } catch (err) {
        stopped = true;
        if (err && err.message === 'unauthorized') onPause();
        else onError((err && err.message) || 'Kaydedilemedi');
      }
    }
    running = false;
  }

  return {
    push(op) {
      items.push(op);
      run();
    },
    retry() {
      stopped = false;
      run();
    },
    resume() {
      stopped = false;
      run();
    },
    pending: () => items.length,
    ops: () => items.slice(),
  };
}
