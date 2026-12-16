// Thin GitHub REST/GraphQL client for one repo and branch. The token never leaves the Worker.
const API = 'https://api.github.com';
const QUERY = `query($owner:String!,$name:String!,$expr:String!){repository(owner:$owner,name:$name){object(expression:$expr){... on Tree{entries{name oid object{... on Blob{text}}}}}}}`;

export function github(env) {
  if (env.__gh) return env.__gh;
  const [owner, name] = env.REPO.split('/');
  const headers = {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    'User-Agent': 'cleia-painel',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  async function call(method, path, body, extra = {}) {
    const r = await fetch(path.startsWith('http') ? path : `${API}/repos/${env.REPO}${path}`, {
      method, headers: { ...headers, ...extra.headers }, body: body === undefined ? undefined : extra.raw ? body : JSON.stringify(body), ...(extra.raw ? { duplex: 'half' } : {}),
    });
    if (r.status === 422 && path.includes('/git/refs/')) throw { status: 422 };
    if (!r.ok) throw { status: 502, erro: `Falha ao falar com o GitHub (${r.status}). Tente de novo.` };
    return r;
  }
  const j = (r) => r.json();
  return {
    async getHead() {
      const ref = await j(await call('GET', `/git/ref/heads/${env.BRANCH}`));
      const c = await j(await call('GET', `/git/commits/${ref.object.sha}`));
      return { commitSha: ref.object.sha, treeSha: c.tree.sha };
    },
    async readImoveis(commitSha) {
      const r = await j(await call('POST', `${API}/graphql`, { query: QUERY, variables: { owner, name, expr: `${commitSha}:data/imoveis` } }));
      if (r.errors) throw { status: 502, erro: 'Falha ao ler os imóveis no GitHub.' };
      return (r.data.repository.object?.entries || [])
        .filter((e) => e.name.endsWith('.json'))
        .map((e) => ({ slug: e.name.slice(0, -5), sha: e.oid, text: e.object?.text ?? '' }));
    },
    async createBlobText(text) {
      return (await j(await call('POST', '/git/blobs', { content: text, encoding: 'utf-8' }))).sha;
    },
    // Body is already {"content":"<base64>","encoding":"base64"}; streamed so the Worker never buffers media.
    async streamBlob(body, length) {
      return (await j(await call('POST', '/git/blobs', body, { raw: true, headers: { 'Content-Type': 'application/json', 'Content-Length': String(length) } }))).sha;
    },
    async createTree(base, entries) {
      const tree = entries.map((e) => ({ path: e.path, mode: '100644', type: 'blob', sha: e.sha }));
      return (await j(await call('POST', '/git/trees', { base_tree: base, tree }))).sha;
    },
    async createCommit(message, tree, parent) {
      const author = { name: 'Painel Cléia', email: 'painel@users.noreply.github.com' };
      return (await j(await call('POST', '/git/commits', { message, tree, parents: [parent], author }))).sha;
    },
    async updateRef(sha) {
      await call('PATCH', `/git/refs/heads/${env.BRANCH}`, { sha, force: false });
    },
    async latestRun() {
      const r = await j(await call('GET', `/actions/workflows/site.yml/runs?branch=${env.BRANCH}&per_page=1`));
      const run = r.workflow_runs?.[0];
      return run ? { status: run.status, conclusion: run.conclusion, html_url: run.html_url } : null;
    },
    async raw(path) {
      return call('GET', `/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${env.BRANCH}`, undefined, { headers: { Accept: 'application/vnd.github.raw' } });
    },
  };
}
