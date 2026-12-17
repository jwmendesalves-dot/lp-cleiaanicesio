// Login by e-mail + password for the two panel users. Hashes live in the USERS secret
// ({"email": "pbkdf2$<iter>$<salt>$<hash>"}); sessions are HMAC-signed cookies with no expiry
// (asked for). Logging everyone out = rotate SESSION_KEY; removing a user from USERS also locks them out.
// shortcut: no lockout after failed tries (no storage); relies on long random passwords. Add KV rate limit if exposed to abuse.
const ITER = 20000; // kept low for the free plan's 10 ms CPU budget; strength comes from password length
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function derive(senha, salt, iter) {
  const k = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256));
}

export async function hashSenha(senha) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64u(salt)}$${b64u(await derive(senha, salt, ITER))}`;
}

export async function verificarSenha(senha, hash) {
  try {
    const [tipo, iter, salt, esperado] = hash.split('$');
    if (tipo !== 'pbkdf2') return false;
    const a = await derive(senha, unb64u(salt), Number(iter));
    const b = unb64u(esperado);
    let diff = a.length ^ b.length;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ (b[i] ?? 0);
    return diff === 0;
  } catch {
    return false;
  }
}

const hmacKey = (key) => crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const usuarios = (json) => { try { return JSON.parse(json || '{}'); } catch { return {}; } };

export async function criarSessao(email, key) {
  const e = b64u(enc.encode(email));
  return `${e}.${b64u(await crypto.subtle.sign('HMAC', await hmacKey(key), enc.encode(e)))}`;
}

export async function lerSessao(cookie, key, usersJson) {
  try {
    const [e, sig] = String(cookie || '').split('.');
    if (!e || !sig || !key) return null;
    if (!(await crypto.subtle.verify('HMAC', await hmacKey(key), unb64u(sig), enc.encode(e)))) return null;
    const email = new TextDecoder().decode(unb64u(e));
    if (usersJson !== undefined && !usuarios(usersJson)[email]) return null;
    return email;
  } catch {
    return null;
  }
}

export async function entrar(email, senha, env) {
  const e = String(email || '').trim().toLowerCase();
  const hash = usuarios(env.USERS)[e];
  if (!hash || !env.SESSION_KEY || !(await verificarSenha(String(senha || ''), hash))) return null;
  return e;
}
