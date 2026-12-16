import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toBlobBody } from '../public/media.js';

test('toBlobBody base64 survives chunk boundaries', async () => {
  const bytes = new Uint8Array(3 * 0x4000 * 2 + 7).map((_, i) => (i * 31) % 256);
  const body = JSON.parse(await (await toBlobBody(new Blob([bytes]))).text());
  assert.equal(body.encoding, 'base64');
  assert.ok(Buffer.from(body.content, 'base64').equals(Buffer.from(bytes)), 'bytes differ');
});
