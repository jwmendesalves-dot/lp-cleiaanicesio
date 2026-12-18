import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashSenha, verificarSenha, criarSessao, lerSessao, entrar, MAX_FALHAS, BLOQUEIO } from '../src/auth.js';

// In-memory stand-in for the TENTATIVAS KV namespace; records the TTL of each put.
function fakeKV() {
  const m = new Map();
  return { m, ttl: {}, async get(k) { return m.get(k) ?? null; }, async put(k, v, o) { m.set(k, v); this.ttl[k] = o?.expirationTtl; }, async delete(k) { m.delete(k); } };
}

const KEY = 'chave-de-teste-com-32-bytes-ou-mais!!';
const users = async () => JSON.stringify({ 'cleia@x.com': await hashSenha('senha-longa-da-cleia') });

test('hash verifies only the right password', async () => {
  const h = await hashSenha('abc123-longa');
  assert.match(h, /^pbkdf2\$\d+\$/);
  assert.equal(await verificarSenha('abc123-longa', h), true);
  assert.equal(await verificarSenha('errada', h), false);
});
test('two hashes of the same password differ (salt)', async () => {
  assert.notEqual(await hashSenha('x-longa'), await hashSenha('x-longa'));
});
test('session cookie round-trips the email', async () => {
  const c = await criarSessao('cleia@x.com', KEY);
  assert.equal(await lerSessao(c, KEY), 'cleia@x.com');
});
test('tampered or foreign-key session is rejected', async () => {
  const c = await criarSessao('cleia@x.com', KEY);
  const [, sig] = c.split('.');
  const forged = `${Buffer.from('outro@x.com').toString('base64url')}.${sig}`;
  assert.equal(await lerSessao(forged, KEY), null);
  assert.equal(await lerSessao(c, 'outra-chave-com-32-bytes-ou-mais!!!!'), null);
  assert.equal(await lerSessao('lixo', KEY), null);
  assert.equal(await lerSessao('', KEY), null);
});
test('entrar accepts known email case-insensitively with right password', async () => {
  const env = { USERS: await users(), SESSION_KEY: KEY, TENTATIVAS: fakeKV() };
  assert.deepEqual(await entrar(' Cleia@X.com ', 'senha-longa-da-cleia', env), { email: 'cleia@x.com' });
});
test('entrar rejects wrong password, unknown email and missing config', async () => {
  const env = { USERS: await users(), SESSION_KEY: KEY, TENTATIVAS: fakeKV() };
  assert.equal((await entrar('cleia@x.com', 'errada', env)).status, 401);
  assert.equal((await entrar('ninguem@x.com', 'senha-longa-da-cleia', env)).status, 401);
  assert.equal((await entrar('cleia@x.com', 'senha-longa-da-cleia', { SESSION_KEY: KEY, TENTATIVAS: fakeKV() })).status, 401);
});
test('after MAX_FALHAS wrong tries the e-mail is locked, even with the right password', async () => {
  const kv = fakeKV();
  const env = { USERS: await users(), SESSION_KEY: KEY, TENTATIVAS: kv };
  for (let i = 1; i < MAX_FALHAS; i++) assert.equal((await entrar('cleia@x.com', 'errada', env)).status, 401);
  assert.equal((await entrar('cleia@x.com', 'errada', env)).status, 429);
  assert.equal(kv.ttl['falhas:cleia@x.com'], BLOQUEIO);
  const r = await entrar('cleia@x.com', 'senha-longa-da-cleia', env);
  assert.equal(r.status, 429);
  kv.m.clear(); // TTL expired
  assert.deepEqual(await entrar('cleia@x.com', 'senha-longa-da-cleia', env), { email: 'cleia@x.com' });
});
test('success resets the counter; unknown e-mails are never counted', async () => {
  const kv = fakeKV();
  const env = { USERS: await users(), SESSION_KEY: KEY, TENTATIVAS: kv };
  await entrar('cleia@x.com', 'errada', env);
  await entrar('cleia@x.com', 'senha-longa-da-cleia', env);
  assert.equal(kv.m.size, 0);
  await entrar('ninguem@x.com', 'x', env);
  assert.equal(kv.m.size, 0);
});
test('warns when 2 or fewer tries are left', async () => {
  const env = { USERS: await users(), SESSION_KEY: KEY, TENTATIVAS: fakeKV() };
  for (let i = 0; i < MAX_FALHAS - 3; i++) await entrar('cleia@x.com', 'errada', env);
  assert.match((await entrar('cleia@x.com', 'errada', env)).erro, /Restam 2/);
});
test('fails closed when the counter store is missing or broken', async () => {
  const sem = { USERS: await users(), SESSION_KEY: KEY };
  assert.equal((await entrar('cleia@x.com', 'senha-longa-da-cleia', sem)).status, 503);
  const quebrado = { ...sem, TENTATIVAS: { get: async () => { throw new Error('kv'); } } };
  assert.equal((await entrar('cleia@x.com', 'senha-longa-da-cleia', quebrado)).status, 503);
});
test('session of a user removed from USERS is rejected', async () => {
  const c = await criarSessao('wadrian@x.com', KEY);
  assert.equal(await lerSessao(c, KEY, await users()), null);
});
