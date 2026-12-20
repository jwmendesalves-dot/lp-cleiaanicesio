// Minimal stand-in for a D1 binding: understands the two statements src/eventos.js uses.
export function fakeD1() {
  const rows = new Map(); // "dia|slug|tipo" -> n
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (!/INSERT INTO eventos/.test(sql)) throw new Error('sql inesperado');
              const k = args.slice(0, 3).join('|');
              rows.set(k, (rows.get(k) || 0) + 1);
              return { success: true };
            },
            async all() {
              if (!/SELECT slug, tipo, SUM\(n\)/.test(sql)) throw new Error('sql inesperado');
              const tot = new Map();
              for (const [k, n] of rows) {
                const [dia, slug, tipo] = k.split('|');
                if (dia >= args[0]) tot.set(`${slug}|${tipo}`, (tot.get(`${slug}|${tipo}`) || 0) + n);
              }
              return { results: [...tot].map(([k, total]) => ({ slug: k.split('|')[0], tipo: k.split('|')[1], total })) };
            },
          };
        },
      };
    },
  };
}
