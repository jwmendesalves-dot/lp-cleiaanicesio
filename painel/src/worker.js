import { entrar, criarSessao, lerSessao } from './auth.js';
import { registrarEvento, estatisticas } from './eventos.js';
import { github } from './github.js';
import { listImoveis, getImovel, saveImovel, deleteImovel } from './imoveis.js';

const MB = 1024 * 1024;
const COOKIE = 'painel';
const COOKIE_ATTRS = 'Path=/; HttpOnly; Secure; SameSite=Strict';
const TEN_YEARS = 10 * 365 * 86400; // no expiry, as asked; revoke by rotating SESSION_KEY
// Raw size caps; the body is base64 JSON, so the wire limit is 4/3 of that plus the wrapper.
// shortcut: video capped at 25 MB (site limit) until build.py compresses video (phase 2); then raise to 70 MB.
const MAX_RAW = { foto: 3 * MB, video: 25 * MB };
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4' };
const json = (body, status = 200) => Response.json(body, { status });
const fail = (e) => (e && e.status ? json(e.erros ? { erro: e.erro, erros: e.erros } : { erro: e.erro || 'Erro.' }, e.status) : null);

async function body(request) {
  try { return await request.json(); } catch { throw { status: 400, erro: 'Pedido inválido.' }; }
}

async function api(request, env, url) {
  const gh = github(env);
  const p = url.pathname;
  const m = p.match(/^\/api\/imoveis\/([a-z0-9-]+)$/);
  const method = request.method;

  if (p === '/api/imoveis' && method === 'GET') return json(await listImoveis(gh));
  if (p === '/api/imoveis' && method === 'POST') {
    const b = await body(request);
    return json(await saveImovel(gh, { slug: null, shaBase: '', dados: b.dados || {}, novas: b.novas || [] }));
  }
  if (m && method === 'GET') {
    const i = await getImovel(gh, m[1]);
    return i ? json(i) : json({ erro: 'Imóvel não encontrado.' }, 404);
  }
  if (m && method === 'PUT') {
    const b = await body(request);
    return json(await saveImovel(gh, { slug: m[1], shaBase: b.shaBase || '', dados: b.dados || {}, novas: b.novas || [] }));
  }
  if (m && method === 'DELETE') return json(await deleteImovel(gh, m[1], url.searchParams.get('sha') || ''));
  if (p === '/api/blob' && method === 'POST') {
    const tipo = request.headers.get('X-Tipo');
    const len = Number(request.headers.get('Content-Length'));
    if (!MAX_RAW[tipo] || !(len > 0)) return json({ erro: 'Envio inválido.' }, 400);
    if (len > Math.ceil((MAX_RAW[tipo] * 4) / 3) + 64) {
      return json({ erro: tipo === 'foto' ? 'Foto grande demais.' : 'Vídeo grande demais. Envie um mais curto.' }, 413);
    }
    return json({ sha: await gh.streamBlob(request.body, len) });
  }
  if (p === '/api/status' && method === 'GET') return json(await gh.latestRun());
  if (p === '/api/estatisticas' && method === 'GET') return json(await estatisticas(env.DB));
  if (p.startsWith('/api/midia/') && method === 'GET') {
    const path = decodeURIComponent(p.slice('/api/midia/'.length));
    if (!/^(img|vid)\/[\w.-]+$/.test(path) || path.includes('..')) return json({ erro: 'Caminho inválido.' }, 400);
    const r = await gh.raw(path);
    return new Response(r.body, { status: r.status, headers: { 'Content-Type': TYPES[path.split('.').pop().toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'private, max-age=3600' } });
  }
  return json({ erro: 'não encontrado' }, 404);
}

async function sessao(request, env) {
  if (env.DEV_SKIP_ACCESS === '1') return 'dev@local';
  const c = (request.headers.get('Cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`));
  return lerSessao(c ? c.slice(COOKIE.length + 1) : '', env.SESSION_KEY, env.USERS);
}

async function login(request, env, url) {
  if (url.pathname === '/api/entrar') {
    const b = await request.json().catch(() => ({}));
    const { email, status, erro } = await entrar(b.email, b.senha, env);
    if (!email) return json({ erro }, status);
    const r = json({ email });
    r.headers.set('Set-Cookie', `${COOKIE}=${await criarSessao(email, env.SESSION_KEY)}; ${COOKIE_ATTRS}; Max-Age=${TEN_YEARS}`);
    return r;
  }
  const r = json({ ok: true });
  r.headers.set('Set-Cookie', `${COOKIE}=; ${COOKIE_ATTRS}; Max-Age=0`);
  return r;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Public beacon from the site (navigator.sendBeacon, text/plain): counts only, never fails the visitor's page.
    if (url.pathname === '/api/evento' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      try { return (await registrarEvento(env.DB, b.slug, b.tipo)) ? new Response(null, { status: 204 }) : json({ erro: 'evento inválido' }, 400); }
      catch (e) { console.error(e); return new Response(null, { status: 204 }); }
    }
    // Custom header forces a CORS preflight, so other sites can't post forms with the session cookie.
    if (request.method !== 'GET' && request.headers.get('X-Painel') !== '1') return json({ erro: 'Pedido recusado.' }, 403);
    if (request.method === 'POST' && (url.pathname === '/api/entrar' || url.pathname === '/api/sair')) return login(request, env, url);
    // Public: only the site's own URL, needed before login for the preview CSS and list thumbnails.
    if (url.pathname === '/api/config' && request.method === 'GET') return json({ site_url: env.SITE_URL });
    if (!(await sessao(request, env))) return json({ erro: 'não autorizado' }, 401);
    try {
      return await api(request, env, url);
    } catch (e) {
      const r = fail(e);
      if (r) return r;
      console.error(e);
      return json({ erro: 'Erro inesperado. Tente de novo.' }, 500);
    }
  },
};
