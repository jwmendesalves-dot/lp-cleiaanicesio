import { test } from 'node:test';
import assert from 'node:assert/strict';
import { github } from '../src/github.js';

const env = { GITHUB_TOKEN: 't', REPO: 'o/r', BRANCH: 'painel-teste' };
function stub(handler) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push({ url, init }); return handler(url, init); };
  return calls;
}

test('getHead reads ref then commit', async () => {
  stub((url) => url.endsWith('/git/ref/heads/painel-teste')
    ? Response.json({ object: { sha: 'c1' } })
    : Response.json({ tree: { sha: 't1' } }));
  assert.deepEqual(await github(env).getHead(), { commitSha: 'c1', treeSha: 't1' });
});

test('readImoveis is one GraphQL call pinned to the commit', async () => {
  const calls = stub(() => Response.json({ data: { repository: { object: { entries: [
    { name: 'casa.json', oid: 'b1', object: { text: '{"titulo":"Casa"}' } },
    { name: 'README', oid: 'b2', object: { text: 'x' } },
  ] } } } }));
  const r = await github(env).readImoveis('c1');
  assert.deepEqual(r, [{ slug: 'casa', sha: 'b1', text: '{"titulo":"Casa"}' }]);
  assert.equal(calls.length, 1);
  assert.match(JSON.parse(calls[0].init.body).variables.expr, /^c1:data\/imoveis$/);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer t');
});

test('updateRef non fast-forward throws status 422', async () => {
  stub(() => new Response('{"message":"Update is not a fast forward"}', { status: 422 }));
  await assert.rejects(github(env).updateRef('c2'), { status: 422 });
});

test('other GitHub errors throw 502 with a Portuguese message', async () => {
  stub(() => new Response('{}', { status: 500 }));
  await assert.rejects(github(env).getHead(), (e) => e.status === 502 && /GitHub/.test(e.erro));
});

test('streamBlob forwards the body untouched and returns sha', async () => {
  const calls = stub(() => Response.json({ sha: 'b9' }, { status: 201 }));
  const body = new Blob(['{"content":"aGk=","encoding":"base64"}']).stream();
  assert.equal(await github(env).streamBlob(body, 38), 'b9');
  assert.equal(calls[0].init.body, body);
  assert.equal(calls[0].init.duplex, 'half');
});

test('env.__gh overrides for tests', () => {
  const fake = {};
  assert.equal(github({ __gh: fake }), fake);
});
