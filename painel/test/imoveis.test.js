import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.js';
import { listImoveis, getImovel, saveImovel, deleteImovel } from '../src/imoveis.js';

const j = (o) => JSON.stringify(o, null, 2);
const casa = { titulo: 'Casa', tipo: 'Venda', preco: 'R$ 1', fotos: ['img/c1.webp', 'img/shared.webp'] };
const sala = { titulo: 'Sala', tipo: 'Venda', preco: 'R$ 2', fotos: ['img/shared.webp'] };
const repo = () => fakeGitHub({
  'data/imoveis/casa.json': j(casa), 'data/imoveis/sala.json': j(sala),
  'img/c1.webp': 'c1', 'img/shared.webp': 's', 'build.py': 'x',
});
async function blob(gh, text) { return gh.createBlobText(text); }

test('lists listings with sha and data', async () => {
  const l = await listImoveis(repo());
  assert.deepEqual(l.map((i) => i.slug).sort(), ['casa', 'sala']);
  assert.equal(l.find((i) => i.slug === 'casa').dados.preco, 'R$ 1');
  assert.ok(l[0].sha);
});

test('creates listing with new photos in one commit', async () => {
  const gh = repo();
  const b = await blob(gh, 'foto');
  const r = await saveImovel(gh, { slug: null, shaBase: '', dados: { titulo: 'Apê Novo', tipo: 'Venda', preco: 'R$ 3', fotos: ['novo:1'] }, novas: [{ sha: b, tipo: 'foto', ext: 'jpg', ref: 'novo:1' }] });
  assert.equal(gh.commitsMade, 1);
  assert.equal(r.slug, 'ape-novo');
  const d = JSON.parse(gh.files()['data/imoveis/ape-novo.json']);
  assert.match(d.fotos[0], /^img\/ape-novo-[0-9a-f]{6}\.jpg$/);
  assert.equal(gh.files()[d.fotos[0]], 'foto');
  assert.equal(gh.lastMessage(), 'Painel: criar Apê Novo');
});

test('create with taken slug gets suffix', async () => {
  const gh = repo();
  const r = await saveImovel(gh, { slug: null, shaBase: '', dados: { ...casa }, novas: [] });
  assert.equal(r.slug, 'casa-2');
});

test('save rejects stale sha', async () => {
  const gh = repo();
  await assert.rejects(saveImovel(gh, { slug: 'casa', shaBase: 'velho', dados: casa, novas: [] }), { status: 409 });
  assert.equal(gh.commitsMade, 0);
});

test('edit removes orphan photo but keeps shared one', async () => {
  const gh = repo();
  const { sha } = await getImovel(gh, 'casa');
  await saveImovel(gh, { slug: 'casa', shaBase: sha, dados: { ...casa, fotos: ['img/shared.webp'] }, novas: [] });
  const f = gh.files();
  assert.equal('img/c1.webp' in f, false);
  assert.equal(f['img/shared.webp'], 's');
  assert.equal(gh.lastMessage(), 'Painel: editar Casa');
});

test('slug not changed when titulo edited', async () => {
  const gh = repo();
  const { sha } = await getImovel(gh, 'casa');
  const r = await saveImovel(gh, { slug: 'casa', shaBase: sha, dados: { ...casa, titulo: 'Casa Reformada' }, novas: [] });
  assert.equal(r.slug, 'casa');
  assert.equal(JSON.parse(gh.files()['data/imoveis/casa.json']).titulo, 'Casa Reformada');
});

test('delete keeps shared media', async () => {
  const gh = repo();
  const { sha } = await getImovel(gh, 'casa');
  await deleteImovel(gh, 'casa', sha);
  const f = gh.files();
  assert.equal('data/imoveis/casa.json' in f, false);
  assert.equal('img/c1.webp' in f, false);
  assert.equal(f['img/shared.webp'], 's');
  assert.equal(gh.lastMessage(), 'Painel: excluir Casa');
});

test('delete with stale sha is 409', async () => {
  await assert.rejects(deleteImovel(repo(), 'casa', 'velho'), { status: 409 });
});

test('retries once on 422', async () => {
  const gh = repo();
  gh.fail422 = 1;
  const { sha } = await getImovel(gh, 'casa');
  await saveImovel(gh, { slug: 'casa', shaBase: sha, dados: { ...casa, preco: 'R$ 5' }, novas: [] });
  assert.equal(JSON.parse(gh.files()['data/imoveis/casa.json']).preco, 'R$ 5');
});

test('503 after second 422', async () => {
  const gh = repo();
  gh.fail422 = 2;
  const { sha } = await getImovel(gh, 'casa');
  await assert.rejects(saveImovel(gh, { slug: 'casa', shaBase: sha, dados: casa, novas: [] }), { status: 503 });
});

test('invalid dados is 400 with errors', async () => {
  await assert.rejects(saveImovel(repo(), { slug: null, shaBase: '', dados: { titulo: '', fotos: [] }, novas: [] }),
    (e) => e.status === 400 && e.erros.length >= 2);
});

test('new media with wrong extension or unused ref is 400', async () => {
  const gh = repo();
  const b = await blob(gh, 'x');
  await assert.rejects(saveImovel(gh, { slug: null, shaBase: '', dados: { ...casa, titulo: 'Z', fotos: ['novo:1'] }, novas: [{ sha: b, tipo: 'foto', ext: 'exe', ref: 'novo:1' }] }), { status: 400 });
});

test('client cannot point fotos at arbitrary repo paths', async () => {
  const gh = repo();
  await assert.rejects(saveImovel(gh, { slug: null, shaBase: '', dados: { ...casa, titulo: 'Z', fotos: ['build.py'] }, novas: [] }), { status: 400 });
});

test('video gets a vid/ path', async () => {
  const gh = repo();
  const b = await blob(gh, 'mp4');
  const r = await saveImovel(gh, { slug: null, shaBase: '', dados: { ...casa, titulo: 'V', video: 'novo:v' }, novas: [{ sha: b, tipo: 'video', ext: 'mp4', ref: 'novo:v' }] });
  assert.match(JSON.parse(gh.files()[`data/imoveis/${r.slug}.json`]).video, /^vid\/v-[0-9a-f]{6}\.mp4$/);
});

test('kept path that belongs to no listing is 400 (would crash build.py)', async () => {
  const gh = repo();
  const { sha } = await getImovel(gh, 'casa');
  await assert.rejects(saveImovel(gh, { slug: 'casa', shaBase: sha, dados: { ...casa, fotos: ['img/cleia_hero.webp'] }, novas: [] }), { status: 400 });
});
test('kept path from another listing is allowed', async () => {
  const gh = repo();
  const { sha } = await getImovel(gh, 'casa');
  await saveImovel(gh, { slug: 'casa', shaBase: sha, dados: { ...casa, fotos: ['img/c1.webp', 'img/shared.webp'] }, novas: [] });
});

test('new listing gets the next reference code', async () => {
  const gh = fakeGitHub({ 'data/imoveis/casa.json': j({ ...casa, codigo: 'CA-002' }), 'data/imoveis/sala.json': j({ ...sala, codigo: 'CA-010' }), 'img/c1.webp': 'c1', 'img/shared.webp': 's' });
  const r = await saveImovel(gh, { slug: null, shaBase: '', dados: { ...casa, titulo: 'Nova', codigo: 'CA-999' }, novas: [] });
  assert.equal(r.dados.codigo, 'CA-011');
});
test('edit keeps the stored code even if the client sends another', async () => {
  const gh = fakeGitHub({ 'data/imoveis/casa.json': j({ ...casa, codigo: 'CA-002' }), 'img/c1.webp': 'c1', 'img/shared.webp': 's' });
  const { sha } = await getImovel(gh, 'casa');
  const r = await saveImovel(gh, { slug: 'casa', shaBase: sha, dados: { ...casa, codigo: 'CA-500' }, novas: [] });
  assert.equal(r.dados.codigo, 'CA-002');
});
test('edit of a listing without code assigns one', async () => {
  const gh = repo();
  const { sha } = await getImovel(gh, 'casa');
  const r = await saveImovel(gh, { slug: 'casa', shaBase: sha, dados: casa, novas: [] });
  assert.equal(r.dados.codigo, 'CA-001');
});
test('duplicate reuses photos of another listing', async () => {
  const gh = repo();
  const r = await saveImovel(gh, { slug: null, shaBase: '', dados: { ...casa, titulo: 'Casa (cópia)' }, novas: [] });
  assert.deepEqual(JSON.parse(gh.files()[`data/imoveis/${r.slug}.json`]).fotos, casa.fotos);
});
