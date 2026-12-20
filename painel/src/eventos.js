// Visit/click counters per listing, one row per day. Public input: only whitelisted types and slug-shaped names.
// shortcut: no bot/duplicate filtering (counts every page view that runs JS); add per-IP dedupe if numbers look inflated.
export const TIPOS_EVENTO = ['visita', 'whatsapp', 'compartilhar'];
const hoje = () => new Date().toISOString().slice(0, 10);

export async function registrarEvento(db, slug, tipo) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug || '') || !TIPOS_EVENTO.includes(tipo)) return false;
  if (db) {
    await db.prepare('INSERT INTO eventos (dia, slug, tipo, n) VALUES (?, ?, ?, 1) ON CONFLICT (dia, slug, tipo) DO UPDATE SET n = n + 1')
      .bind(hoje(), slug, tipo).run();
  }
  return true;
}

export async function estatisticas(db, dias = 30) {
  if (!db) return {};
  const desde = new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10);
  const { results } = await db.prepare('SELECT slug, tipo, SUM(n) AS total FROM eventos WHERE dia >= ? GROUP BY slug, tipo').bind(desde).all();
  const out = {};
  for (const r of results) (out[r.slug] ||= {})[r.tipo] = r.total;
  return out;
}
