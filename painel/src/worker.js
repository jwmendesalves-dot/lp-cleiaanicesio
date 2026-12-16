import { verifyAccess } from './access.js';

const json = (body, status = 200) => Response.json(body, { status });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!(await verifyAccess(request, env))) return json({ erro: 'não autorizado' }, 401);
    return json({ erro: 'não encontrado' }, 404);
  },
};
