// Verifies the Cloudflare Access JWT on every API call, so the API stays closed even if
// someone reaches the workers.dev URL without going through Access.
let jwks = null; // { team, keys, at }

export function _resetJwks() { jwks = null; }

const b64uBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64uJson = (s) => JSON.parse(new TextDecoder().decode(b64uBytes(s)));

async function keysFor(team) {
  if (!jwks || jwks.team !== team || Date.now() - jwks.at > 3600_000) {
    const r = await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
    if (!r.ok) return [];
    jwks = { team, keys: (await r.json()).keys || [], at: Date.now() };
  }
  return jwks.keys;
}

export async function verifyAccess(request, env) {
  if (env.DEV_SKIP_ACCESS === '1') return { email: 'dev@local' };
  const t = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!t || !env.ACCESS_TEAM || !env.ACCESS_AUD) return null;
  try {
    const [h, p, s] = t.split('.');
    const head = b64uJson(h);
    if (head.alg !== 'RS256') return null;
    const jwk = (await keysFor(env.ACCESS_TEAM)).find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uBytes(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const c = b64uJson(p);
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!aud.includes(env.ACCESS_AUD) || !(c.exp > Date.now() / 1000)) return null;
    return { email: c.email };
  } catch {
    return null;
  }
}
