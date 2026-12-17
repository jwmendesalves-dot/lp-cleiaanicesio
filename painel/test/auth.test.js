import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashSenha, verificarSenha, criarSessao, lerSessao, entrar } from '../src/auth.js';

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
  const env = { USERS: await users(), SESSION_KEY: KEY };
  assert.equal(await entrar(' Cleia@X.com ', 'senha-longa-da-cleia', env), 'cleia@x.com');
});
test('entrar rejects wrong password, unknown email and missing config', async () => {
  const env = { USERS: await users(), SESSION_KEY: KEY };
  assert.equal(await entrar('cleia@x.com', 'errada', env), null);
  assert.equal(await entrar('ninguem@x.com', 'senha-longa-da-cleia', env), null);
  assert.equal(await entrar('cleia@x.com', 'senha-longa-da-cleia', { SESSION_KEY: KEY }), null);
});
test('session of a user removed from USERS is rejected', async () => {
  const c = await criarSessao('wadrian@x.com', KEY);
  assert.equal(await lerSessao(c, KEY, await users()), null);
});
