// Listing CRUD over a GitHub-like `gh` (src/github.js in production, test/fake-github.js in tests).
// Every save or delete is exactly one commit; conflicts surface as {status, erro}.
import { slugify, uniqueSlug } from './slug.js';
import { validateDados } from './validate.js';

const FOTO_PATH = /^img\/[\w.-]+\.(jpe?g|png|webp)$/i;
const VIDEO_PATH = /^vid\/[\w.-]+\.mp4$/i;
const EXT = { foto: ['jpg', 'webp'], video: ['mp4'] };
const fail = (status, erro, extra = {}) => Object.assign({ status, erro }, extra);
const hex6 = () => [...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, '0')).join('');
const media = (d) => [...(d.fotos || []), ...(d.video ? [d.video] : [])];
const parse = (x) => { try { return JSON.parse(x.text); } catch { return {}; } };

export async function listImoveis(gh) {
  const { commitSha } = await gh.getHead();
  return (await gh.readImoveis(commitSha)).map((x) => ({ slug: x.slug, sha: x.sha, dados: parse(x) }));
}

export async function getImovel(gh, slug) {
  return (await listImoveis(gh)).find((i) => i.slug === slug) || null;
}

// Media still used by some listing other than `slug` must survive a delete or edit.
function orphans(old, keep, all, slug) {
  const used = new Set(all.filter((x) => x.slug !== slug).flatMap((x) => media(parse(x))));
  return media(old).filter((p) => !keep.includes(p) && !used.has(p));
}

async function commitWithRetry(gh, build) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const head = await gh.getHead();
    const { entries, msg, result } = await build(head, await gh.readImoveis(head.commitSha));
    const tree = await gh.createTree(head.treeSha, entries);
    const commit = await gh.createCommit(msg, tree, head.commitSha);
    try {
      await gh.updateRef(commit);
      return { ...result, commit };
    } catch (e) {
      if (e?.status !== 422) throw e;
    }
  }
  throw fail(503, 'Não salvou: o site estava sendo atualizado. Tente de novo em instantes.');
}

export async function saveImovel(gh, { slug, shaBase, dados, novas = [] }) {
  return commitWithRetry(gh, async (head, all) => {
    let s = slug;
    let old = null;
    if (!s) {
      s = uniqueSlug(slugify(dados.titulo), new Set(all.map((x) => x.slug)));
    } else {
      const cur = all.find((x) => x.slug === s);
      if (!cur) throw fail(404, 'Imóvel não encontrado.');
      if (cur.sha !== shaBase) throw fail(409, 'Alguém mudou este imóvel. Recarregue para ver a versão nova; seu texto continua guardado.');
      old = parse(cur);
    }
    // Reference code (CA-001…): kept forever once given; new or old code-less listings get the next free number.
    const usados = all.map((x) => Number((parse(x).codigo || '').slice(3)) || 0);
    const codigo = old?.codigo || `CA-${String(Math.max(0, ...usados) + 1).padStart(3, '0')}`;
    const paths = {};
    const entries = [];
    for (const n of novas) {
      if (!EXT[n.tipo]?.includes(n.ext) || typeof n.sha !== 'string' || !n.ref) throw fail(400, 'Arquivo de mídia inválido.');
      paths[n.ref] = `${n.tipo === 'foto' ? 'img' : 'vid'}/${s}-${hex6()}.${n.ext}`;
      entries.push({ path: paths[n.ref], sha: n.sha });
    }
    const d = { ...dados, codigo, fotos: (dados.fotos || []).map((f) => paths[f] || f), video: paths[dados.video] || dados.video };
    const v = validateDados(d);
    if (!v.ok) throw fail(400, v.erros[0], { erros: v.erros });
    if (!v.dados.fotos.every((f) => FOTO_PATH.test(f)) || (v.dados.video && !VIDEO_PATH.test(v.dados.video))) throw fail(400, 'Foto ou vídeo inválido.');
    if (Object.keys(paths).some((ref) => !media(v.dados).includes(paths[ref]))) throw fail(400, 'Arquivo enviado e não usado.');
    // A kept path must exist: build.py crashes on a missing file (e.g. a photo deleted by someone else meanwhile).
    const known = new Set([...Object.values(paths), ...(old ? media(old) : []), ...all.filter((x) => x.slug !== s).flatMap((x) => media(parse(x)))]);
    if (!media(v.dados).every((m) => known.has(m))) throw fail(400, 'Uma foto ou vídeo deste imóvel não existe mais. Recarregue e confira as fotos.');
    entries.push({ path: `data/imoveis/${s}.json`, sha: await gh.createBlobText(JSON.stringify(v.dados, null, 2) + '\n') });
    if (old) for (const p of orphans(old, media(v.dados), all, s)) entries.push({ path: p, sha: null });
    return { entries, msg: `Painel: ${old ? 'editar' : 'criar'} ${v.dados.titulo}`, result: { slug: s, dados: v.dados } };
  });
}

export async function deleteImovel(gh, slug, sha) {
  return commitWithRetry(gh, async (head, all) => {
    const cur = all.find((x) => x.slug === slug);
    if (!cur) throw fail(404, 'Imóvel não encontrado.');
    if (cur.sha !== sha) throw fail(409, 'Alguém mudou este imóvel. Recarregue antes de excluir.');
    const old = parse(cur);
    const entries = [{ path: `data/imoveis/${slug}.json`, sha: null }, ...orphans(old, [], all, slug).map((p) => ({ path: p, sha: null }))];
    return { entries, msg: `Painel: excluir ${old.titulo || slug}`, result: { slug } };
  });
}
