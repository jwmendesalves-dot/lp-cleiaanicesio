import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { fakeGitHub } from './fake-github.js';

const casa = JSON.stringify({ titulo: 'Casa', tipo: 'Venda', preco: 'R$ 1', fotos: ['img/c1.webp'] });
function env(extra = {}) {
  const gh = fakeGitHub({ 'data/imoveis/casa.json': casa, 'img/c1.webp': 'c1' });
  gh.raw = async (p) => new Response(gh.files()[p] ?? null, { status: gh.files()[p] ? 200 : 404 });
  gh.latestRun = async () => ({ status: 'completed', conclusion: 'success', html_url: 'u' });
  const m = new Map();
  const TENTATIVAS = { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
  return { DEV_SKIP_ACCESS: '1', SITE_URL: 'https://site/', __gh: gh, ASSETS: { fetch: () => new Response('asset') }, TENTATIVAS, ...extra };
}
const call = (e, method, path, body, headers = {}) => worker.fetch(new Request(`https://p${path}`, { method, body, headers: method === 'GET' ? headers : { 'X-Painel': '1', ...headers }, duplex: 'half' }), e);

test('401 without session', async () => {
  const r = await call(env({ DEV_SKIP_ACCESS: '' }), 'GET', '/api/imoveis');
  assert.equal(r.status, 401);
});
test('login sets a long-lived HttpOnly cookie that opens the API', async () => {
  const { hashSenha } = await import('../src/auth.js');
  const e = env({ DEV_SKIP_ACCESS: '', SESSION_KEY: 'k'.repeat(40), USERS: JSON.stringify({ 'c@x.com': await hashSenha('senha-boa-longa') }) });
  const bad = await call(e, 'POST', '/api/entrar', JSON.stringify({ email: 'c@x.com', senha: 'x' }));
  assert.equal(bad.status, 401);
  const ok = await call(e, 'POST', '/api/entrar', JSON.stringify({ email: 'c@x.com', senha: 'senha-boa-longa' }));
  assert.equal(ok.status, 200);
  const ck = ok.headers.get('Set-Cookie');
  assert.match(ck, /HttpOnly/); assert.match(ck, /Secure/); assert.match(ck, /SameSite=Strict/);
  assert.ok(Number(ck.match(/Max-Age=(\d+)/)[1]) >= 10 * 365 * 86400);
  const r = await call(e, 'GET', '/api/imoveis', undefined, { Cookie: ck.split(';')[0] });
  assert.equal(r.status, 200);
  const out = await call(e, 'POST', '/api/sair', '', { Cookie: ck.split(';')[0] });
  assert.match(out.headers.get('Set-Cookie'), /Max-Age=0/);
});
test('login locks the e-mail after 5 wrong passwords (429)', async () => {
  const { hashSenha } = await import('../src/auth.js');
  const e = env({ DEV_SKIP_ACCESS: '', SESSION_KEY: 'k'.repeat(40), USERS: JSON.stringify({ 'c@x.com': await hashSenha('senha-boa-longa') }) });
  for (let i = 0; i < 4; i++) assert.equal((await call(e, 'POST', '/api/entrar', JSON.stringify({ email: 'c@x.com', senha: 'x' }))).status, 401);
  const r = await call(e, 'POST', '/api/entrar', JSON.stringify({ email: 'c@x.com', senha: 'x' }));
  assert.equal(r.status, 429);
  assert.match((await r.json()).erro, /30 minutos/);
  assert.equal((await call(e, 'POST', '/api/entrar', JSON.stringify({ email: 'c@x.com', senha: 'senha-boa-longa' }))).status, 429);
});
test('login needs X-Painel too', async () => {
  const r = await worker.fetch(new Request('https://p/api/entrar', { method: 'POST', body: '{}' }), env({ DEV_SKIP_ACCESS: '' }));
  assert.equal(r.status, 403);
});
test('non-api paths go to assets without auth', async () => {
  assert.equal(await (await call(env({ DEV_SKIP_ACCESS: '' }), 'GET', '/')).text(), 'asset');
});
test('list returns listings', async () => {
  const r = await (await call(env(), 'GET', '/api/imoveis')).json();
  assert.equal(r[0].slug, 'casa');
});
test('get one and 404 for missing', async () => {
  const e = env();
  assert.equal((await (await call(e, 'GET', '/api/imoveis/casa')).json()).dados.titulo, 'Casa');
  assert.equal((await call(e, 'GET', '/api/imoveis/nao-existe')).status, 404);
});
test('config exposes site url', async () => {
  assert.deepEqual(await (await call(env(), 'GET', '/api/config')).json(), { site_url: 'https://site/' });
});
test('blob too large 413', async () => {
  const r = await call(env(), 'POST', '/api/blob', 'x', { 'X-Tipo': 'foto', 'Content-Length': String(5 * 1024 * 1024) });
  assert.equal(r.status, 413);
});
test('blob without length or bad tipo 400', async () => {
  assert.equal((await call(env(), 'POST', '/api/blob', 'x', { 'X-Tipo': 'exe', 'Content-Length': '1' })).status, 400);
});
test('blob uploads and returns sha', async () => {
  const body = '{"content":"aGk=","encoding":"base64"}';
  const r = await call(env(), 'POST', '/api/blob', body, { 'X-Tipo': 'foto', 'Content-Length': String(body.length) });
  assert.equal(r.status, 200);
  assert.ok((await r.json()).sha);
});
test('create then conflicting put 409 passes through', async () => {
  const e = env();
  const created = await call(e, 'POST', '/api/imoveis', JSON.stringify({ dados: JSON.parse(casa) }), { 'Content-Type': 'application/json' });
  assert.equal((await created.json()).slug, 'casa-2');
  const r = await call(e, 'PUT', '/api/imoveis/casa', JSON.stringify({ shaBase: 'velho', dados: JSON.parse(casa) }));
  assert.equal(r.status, 409);
  assert.match((await r.json()).erro, /Recarregue/);
});
test('delete needs matching sha', async () => {
  const e = env();
  const { sha } = await (await call(e, 'GET', '/api/imoveis/casa')).json();
  assert.equal((await call(e, 'DELETE', `/api/imoveis/casa?sha=${sha}`)).status, 200);
});
test('midia rejects paths outside img and vid', async () => {
  assert.notEqual((await call(env(), 'GET', '/api/midia/../build.py')).status, 200); // URL normalizes ../ away
  assert.equal((await call(env(), 'GET', '/api/midia/img/%2E%2E/build.py')).status, 400);
  assert.equal((await call(env(), 'GET', '/api/midia/data/imoveis/casa.json')).status, 400);
});
test('midia serves repo image', async () => {
  const r = await call(env(), 'GET', '/api/midia/img/c1.webp');
  assert.equal(await r.text(), 'c1');
  assert.match(r.headers.get('Cache-Control'), /private/);
  assert.equal(r.headers.get('Content-Type'), 'image/webp'); // Safari needs real types for video too
});
test('status returns latest run', async () => {
  assert.equal((await (await call(env(), 'GET', '/api/status')).json()).conclusion, 'success');
});
test('bad json body is 400', async () => {
  assert.equal((await call(env(), 'POST', '/api/imoveis', '{oops')).status, 400);
});

test('writes without X-Painel header are 403 (CSRF)', async () => {
  const r = await worker.fetch(new Request('https://p/api/imoveis', { method: 'POST', body: JSON.stringify({ dados: {} }), headers: { 'Content-Type': 'text/plain' } }), env());
  assert.equal(r.status, 403);
});
test('video over 25 MB is 413 until the build compresses video', async () => {
  const r = await call(env(), 'POST', '/api/blob', 'x', { 'X-Tipo': 'video', 'Content-Length': String(Math.ceil(26 * 1024 * 1024 * 4 / 3)) });
  assert.equal(r.status, 413);
});

test('config is readable before login (preview CSS and thumbnails need SITE_URL)', async () => {
  const r = await call(env({ DEV_SKIP_ACCESS: '' }), 'GET', '/api/config');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { site_url: 'https://site/' });
});
