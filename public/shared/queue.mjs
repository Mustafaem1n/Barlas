// Sıralı işlem kuyruğu: işlemler tek tek gönderilir (sunucuda oku-değiştir-yaz çakışmasın).
// - Geçici hata (ağ, 5xx): durur, işlemi kaybetmeden bekler; retry() ile devam eder.
// - Oturum düştü ('unauthorized'): durur; resume() ile devam eder.
// - Kalıcı ret (4xx): o işlem atlanır, onReject ile bildirilir, kuyruk devam eder.
// onChange(items) her değişiklikte çağrılır (sayfa kapanırsa kaybolmasın diye saklamak için).
export function createQueue({
  send, initial = [], onState = () => {}, onError = () => {}, onPause = () => {},
  onReject = () => {}, onChange = () => {},
}) {
  const items = [...initial];
  let running = false;
  let stopped = false;

  const changed = () => onChange(items.slice());

  async function run() {
    if (running || stopped) return;
    running = true;
    while (items.length && !stopped) {
      const op = items[0];
      try {
        const state = await send(op);
        items.shift();
        changed();
        onError(null);
        onState(state, items.length);
      } catch (err) {
        const message = (err && err.message) || 'Kaydedilemedi';
        const status = err && err.status;
        if (message === 'unauthorized') {
          stopped = true;
          onPause();
        } else if (status >= 400 && status < 500) {
          items.shift();
          changed();
          onReject(op, message, items.length);
        } else {
          stopped = true;
          onError(message);
        }
      }
    }
    running = false;
  }

  return {
    push(op) {
      items.push(op);
      changed();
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
    start: () => run(),
    pending: () => items.length,
    ops: () => items.slice(),
  };
}
