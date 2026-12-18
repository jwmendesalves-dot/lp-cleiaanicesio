// Login by e-mail + password for the two panel users. Hashes live in the USERS secret
// ({"email": "pbkdf2$<iter>$<salt>$<hash>"}); sessions are HMAC-signed cookies with no expiry
// (asked for). Logging everyone out = rotate SESSION_KEY; removing a user from USERS also locks them out.
// Lockout: after MAX_FALHAS wrong passwords for a known e-mail, that e-mail is blocked for BLOQUEIO s (KV TENTATIVAS).
// Only known e-mails are counted, so random e-mails can't burn the KV free-tier write quota.
// shortcut: KV is eventually consistent, so a few extra tries can slip through across Cloudflare locations; use a Durable Object if that matters.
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

export const MAX_FALHAS = 5;
export const BLOQUEIO = 30 * 60;
const ERRADO = { status: 401, erro: 'E-mail ou senha incorretos.' };

// Returns { email } on success, else { status, erro }. Fails closed when the counter can't be read or written.
export async function entrar(email, senha, env) {
  const e = String(email || '').trim().toLowerCase();
  const hash = usuarios(env.USERS)[e];
  if (!hash || !env.SESSION_KEY) return ERRADO;
  const chave = `falhas:${e}`;
  try {
    const falhas = Number(await env.TENTATIVAS.get(chave)) || 0;
    if (falhas >= MAX_FALHAS) return { status: 429, erro: 'Muitas tentativas erradas. Espere 30 minutos e tente de novo.' };
    if (await verificarSenha(String(senha || ''), hash)) {
      if (falhas) await env.TENTATIVAS.delete(chave);
      return { email: e };
    }
    await env.TENTATIVAS.put(chave, String(falhas + 1), { expirationTtl: BLOQUEIO });
    const restam = MAX_FALHAS - falhas - 1;
    if (!restam) return { status: 429, erro: 'Muitas tentativas erradas. Espere 30 minutos e tente de novo.' };
    return restam <= 2 ? { ...ERRADO, erro: `${ERRADO.erro} Restam ${restam} tentativa(s) antes de bloquear por 30 minutos.` } : ERRADO;
  } catch {
    return { status: 503, erro: 'Não deu para entrar agora. Tente de novo em instantes.' };
  }
}
