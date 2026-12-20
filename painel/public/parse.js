// Reads price and sizes out of a pasted WhatsApp listing. Pure: runs in the browser and in node --test.
const NUM = '(\\d[\\d.,]*)';
const MULT = '(milh(?:ão|ao|ões|oes)|mil|mi|k)(?![a-zà-ú])';

function toNumber(raw, hasMult) {
  let s = raw.replace(/[.,]$/, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/\.\d{3}(\.|$)/.test(s)) s = s.replace(/\./g, '');
  else if (!hasMult) s = s.replace(/\./g, '');
  return Number(s);
}

const brl = (n) => 'R$ ' + Math.round(n).toLocaleString('pt-BR');

function prices(t) {
  const re = new RegExp(`(R\\$\\s*)?${NUM}\\s*(?:${MULT})?`, 'giu');
  const out = [];
  for (const m of t.matchAll(re)) {
    const [, rs, raw, mult] = m;
    if (!rs && !mult) continue;
    if (/(condom|iptu|taxa)[^\d]{0,20}$/i.test(t.slice(Math.max(0, m.index - 25), m.index))) continue; // fees, not the price
    let n = toNumber(raw, !!mult);
    const u = (mult || '').toLowerCase();
    if (u.startsWith('milh') || u === 'mi') n *= 1e6;
    else if (u === 'mil' || u === 'k') n *= 1e3;
    if (n >= 100) out.push(brl(n));
  }
  return out;
}

function count(t, words) {
  const m = t.match(new RegExp(`(\\d+)\\s*(?:${words})(?![a-zà-ú])`, 'iu'));
  return m ? Number(m[1]) : undefined;
}

export function parseWhatsApp(texto) {
  const t = String(texto || '');
  const r = {};
  const p = prices(t);
  if (p.length) r.preco = p[p.length - 1];
  if (p.length > 1) r.preco_antigo = p[0];
  const a = t.match(new RegExp(`${NUM}\\s*(?:m²|m2|metros?)(?![a-zà-ú])`, 'iu'));
  if (a) r.area = toNumber(a[1], false);
  const q = count(t, 'quartos?|qts?|dormit[óo]rios?|dorms?');
  const s = count(t, 'su[ií]tes?');
  const v = count(t, 'vagas?|garagens?');
  if (q !== undefined) r.quartos = q;
  if (s !== undefined) r.suites = s;
  if (v !== undefined) r.vagas = v;
  const b = count(t, 'banheiros?|wcs?');
  if (b !== undefined) r.banheiros = b;
  for (const [k, palavra] of [['condominio', 'condom[ií]nio|cond\\.'], ['iptu', 'iptu']]) {
    const m = t.match(new RegExp(`(?:${palavra})[^\\d]{0,20}?(?:R\\$\\s*)?(\\d[\\d.,]*)`, 'iu'));
    if (m) r[k] = brl(toNumber(m[1], false));
  }
  return r;
}
