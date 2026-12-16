// In-memory stand-in for src/github.js: same methods, git-like objects.
export function fakeGitHub(files = {}) {
  let n = 0;
  const id = () => `sha${++n}`;
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const blob = (text) => { const s = id(); blobs.set(s, text); return s; };
  const t0 = new Map(Object.entries(files).map(([p, text]) => [p, blob(text)]));
  const tree0 = id(); trees.set(tree0, t0);
  let head = id(); commits.set(head, { tree: tree0, parent: null, msg: 'init' });
  const gh = {
    fail422: 0,
    commitsMade: 0,
    files() { return Object.fromEntries([...trees.get(commits.get(head).tree)].map(([p, s]) => [p, blobs.get(s)])); },
    async getHead() { return { commitSha: head, treeSha: commits.get(head).tree }; },
    async readImoveis(commitSha) {
      const t = trees.get(commits.get(commitSha).tree);
      return [...t].filter(([p]) => /^data\/imoveis\/[^/]+\.json$/.test(p))
        .map(([p, s]) => ({ slug: p.slice(13, -5), sha: s, text: blobs.get(s) }));
    },
    async createBlobText(text) { return blob(text); },
    async streamBlob(body) { return blob(await new Response(body).text()); },
    async createTree(base, entries) {
      const t = new Map(trees.get(base));
      for (const e of entries) e.sha === null ? t.delete(e.path) : t.set(e.path, e.sha);
      const s = id(); trees.set(s, t); return s;
    },
    async createCommit(msg, tree, parent) { const s = id(); commits.set(s, { tree, parent, msg }); return s; },
    async updateRef(sha) {
      if (gh.fail422 > 0) { gh.fail422--; throw { status: 422 }; }
      if (commits.get(sha).parent !== head) throw { status: 422 };
      head = sha; gh.commitsMade++;
    },
    lastMessage() { return commits.get(head).msg; },
  };
  return gh;
}
