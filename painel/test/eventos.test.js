import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { fakeD1 } from './fake-d1.js';
import { fakeGitHub } from './fake-github.js';

const env = (extra = {}) => ({ DB: fakeD1(), __gh: fakeGitHub({}), ASSETS: { fetch: () => new Response('a') }, ...extra });
const beacon = (e, body) => worker.fetch(new Request('https://p/api/evento', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain' } }), e);

test('site beacon counts a visit without login or X-Painel', async () => {
  const e = env();
  const r = await beacon(e, { slug: 'casa-terrea', tipo: 'visita' });
  assert.equal(r.status, 204);
  await beacon(e, { slug: 'casa-terrea', tipo: 'visita' });
  await beacon(e, { slug: 'casa-terrea', tipo: 'whatsapp' });
  const vals = [...e.DB.rows.entries()];
  assert.equal(vals.find(([k]) => k.endsWith('|casa-terrea|visita'))[1], 2);
  assert.equal(vals.find(([k]) => k.endsWith('|casa-terrea|whatsapp'))[1], 1);
});
test('beacon rejects unknown event types and bad slugs', async () => {
  const e = env();
  assert.equal((await beacon(e, { slug: 'casa', tipo: 'hack' })).status, 400);
  assert.equal((await beacon(e, { slug: '../x', tipo: 'visita' })).status, 400);
  assert.equal(e.DB.rows.size, 0);
});
test('stats need login and sum the last 30 days per listing', async () => {
  const e = env();
  await beacon(e, { slug: 'casa', tipo: 'visita' });
  await beacon(e, { slug: 'casa', tipo: 'compartilhar' });
  e.DB.rows.set('2000-01-01|casa|visita', 50); // old, outside the window
  assert.equal((await worker.fetch(new Request('https://p/api/estatisticas'), e)).status, 401);
  const r = await (await worker.fetch(new Request('https://p/api/estatisticas'), { ...e, DEV_SKIP_ACCESS: '1' })).json();
  assert.deepEqual(r.casa, { visita: 1, compartilhar: 1 });
});
test('beacon without a DB binding does not break the site', async () => {
  assert.equal((await beacon(env({ DB: undefined }), { slug: 'casa', tipo: 'visita' })).status, 204);
});
