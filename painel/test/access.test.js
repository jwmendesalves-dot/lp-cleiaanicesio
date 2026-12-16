import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccess, _resetJwks } from '../src/access.js';

const env = { ACCESS_TEAM: 'cleia', ACCESS_AUD: 'aud123' };
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };

async function token(claims) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}
const req = (t) => new Request('https://x/api/imoveis', { headers: t ? { 'Cf-Access-Jwt-Assertion': t } : {} });
const now = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  _resetJwks();
  globalThis.fetch = async (url) => {
    assert.equal(url, 'https://cleia.cloudflareaccess.com/cdn-cgi/access/certs');
    return Response.json({ keys: [jwk] });
  };
});

test('valid token returns email', async () => {
  const t = await token({ aud: ['aud123'], email: 'a@b.c', exp: now() + 60 });
  assert.deepEqual(await verifyAccess(req(t), env), { email: 'a@b.c' });
});
test('wrong aud returns null', async () => {
  const t = await token({ aud: ['outro'], email: 'a@b.c', exp: now() + 60 });
  assert.equal(await verifyAccess(req(t), env), null);
});
test('expired returns null', async () => {
  const t = await token({ aud: ['aud123'], email: 'a@b.c', exp: now() - 1 });
  assert.equal(await verifyAccess(req(t), env), null);
});
test('missing header returns null', async () => {
  assert.equal(await verifyAccess(req(), env), null);
});
test('tampered payload returns null', async () => {
  const t = await token({ aud: ['aud123'], email: 'a@b.c', exp: now() + 60 });
  const [h, , s] = t.split('.');
  const forged = `${h}.${b64u(JSON.stringify({ aud: ['aud123'], email: 'x@y.z', exp: now() + 60 }))}.${s}`;
  assert.equal(await verifyAccess(req(forged), env), null);
});
test('DEV_SKIP_ACCESS bypasses', async () => {
  assert.deepEqual(await verifyAccess(req(), { ...env, DEV_SKIP_ACCESS: '1' }), { email: 'dev@local' });
});
