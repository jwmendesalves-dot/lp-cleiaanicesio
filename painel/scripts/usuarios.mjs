// Creates the panel logins: random password per e-mail, shown ONLY in this terminal,
// hashes sent straight to the Worker secret USERS. Run: node scripts/usuarios.mjs a@x.com b@y.com
// Running it again replaces every password (old ones stop working on the next request).
import { spawnSync } from 'node:child_process';
import { hashSenha } from '../src/auth.js';

const emails = process.argv.slice(2).map((e) => e.trim().toLowerCase()).filter(Boolean);
if (!emails.length || !emails.every((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) {
  console.error('Uso: node scripts/usuarios.mjs email1@x.com email2@y.com');
  process.exit(1);
}
const ALFA = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o/1/l/i: easy to type on a phone
const senha = () => Array.from({ length: 4 }, () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => ALFA[b % ALFA.length]).join('')).join('-');
assert(/^([a-z2-9]{4}-){3}[a-z2-9]{4}$/.test(senha()));
function assert(ok) { if (!ok) throw new Error('senha mal formada'); }

const users = {};
const senhas = [];
for (const e of emails) {
  const s = senha();
  users[e] = await hashSenha(s);
  senhas.push(`${e}  →  ${s}`);
}
const r = spawnSync('npx', ['wrangler', 'secret', 'put', 'USERS', '--env', 'producao'], { input: JSON.stringify(users), stdio: ['pipe', 'inherit', 'inherit'] });
if (r.status !== 0) { console.error('Falhou ao gravar USERS no Cloudflare.'); process.exit(1); }
console.log('\nSenhas novas (anote agora; não ficam salvas em lugar nenhum):\n' + senhas.join('\n'));
