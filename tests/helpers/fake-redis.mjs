// Upstash Redis REST API'sinin kullandığımız komutlarını taklit eden sahte fetch.
export function createFakeRedisFetch() {
  const db = new Map();
  const calls = [];
  const glob = (pattern) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  const run = ([cmd, ...args]) => {
    switch (String(cmd).toUpperCase()) {
      case 'GET': return db.has(args[0]) ? db.get(args[0]) : null;
      case 'MGET': return args.map((k) => (db.has(k) ? db.get(k) : null));
      case 'SET':
        if (args[2] === 'NX' && db.has(args[0])) return null;
        db.set(args[0], String(args[1]));
        return 'OK';
      case 'DEL': return args.reduce((n, k) => n + (db.delete(k) ? 1 : 0), 0);
      case 'SCAN': {
        const i = args.findIndex((a) => String(a).toUpperCase() === 'MATCH');
        const re = glob(args[i + 1]);
        return ['0', [...db.keys()].filter((k) => re.test(k))];
      }
      default: throw new Error(`desteklenmeyen komut ${cmd}`);
    }
  };
  const fetchImpl = async (url, init) => {
    assertAuth(init);
    const body = JSON.parse(init.body);
    calls.push(body);
    try {
      if (String(url).endsWith('/pipeline')) {
        return json(body.map((c) => ({ result: run(c) })));
      }
      return json({ result: run(body) });
    } catch (err) {
      return json({ error: err.message }, 400);
    }
  };
  function assertAuth(init) {
    if (init?.headers?.Authorization !== 'Bearer test-token') throw new Error('yetkisiz');
  }
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  return { fetch: fetchImpl, db, calls };
}
