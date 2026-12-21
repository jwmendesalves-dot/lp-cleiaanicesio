import { parseWhatsApp } from './parse.js';
import { cardHTML } from './card.js';
import { resizePhoto, compressVideo, toBlobBody, VIDEO_FALLBACK_MAX } from './media.js';

const $ = (s) => document.querySelector(s);
const form = $('#form');
const FIELDS = ['titulo', 'tipo', 'local', 'preco', 'preco_antigo', 'area', 'quartos', 'suites', 'vagas', 'banheiros', 'extra', 'resumo', 'diferenciais', 'localizacao', 'condominio', 'iptu', 'ordem', 'status'];
const CHECKS = ['publicado', 'ja_tem_marca'];
const midia = (p) => `/api/midia/${p}`;

let site = '';
let lista = [];
let numeros = {}; // last 30 days per slug: { visita, whatsapp, compartilhar }
// cur: { slug|null, sha, fotos:[{key, path?, blob?, url}], video:{path?|blob?, status, progress} | null }
let cur = null;
let salvando = false;

// ---------- API ----------
async function api(method, path, body, headers = {}) {
  let r;
  try {
    r = await fetch(path, { method, body, headers: method === 'GET' ? headers : { 'X-Painel': '1', ...headers }, credentials: 'same-origin' });
  } catch {
    throw { erro: 'Sem conexão. Confira a internet e tente de novo.' };
  }
  const tipo = r.headers.get('Content-Type') || '';
  if (r.redirected || !tipo.includes('json')) throw { status: r.status, erro: 'Sua sessão expirou. Recarregue a página e entre de novo.' };
  const j = await r.json();
  if (r.status === 401 && path !== '/api/entrar') { mostrarLogin(); throw { status: 401, erro: '' }; }
  if (!r.ok) throw { status: r.status, ...j };
  return j;
}
const apiJSON = (method, path, obj) => api(method, path, JSON.stringify(obj), { 'Content-Type': 'application/json' });

let avisoEm = 0;
function aviso(texto, tipo = '') {
  avisoEm = Date.now();
  const a = $('#aviso');
  a.textContent = texto;
  a.className = `aviso ${tipo}`;
  a.hidden = !texto;
}

// ---------- Draft (localStorage + IndexedDB for files) ----------
const draftKey = () => `rascunho:${cur?.slug || 'novo'}`;
const idb = () => new Promise((ok, no) => {
  const r = indexedDB.open('painel', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('arquivos');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function idbDo(mode, fn) {
  const db = await idb();
  return new Promise((ok, no) => {
    const tx = db.transaction('arquivos', mode);
    const req = fn(tx.objectStore('arquivos'));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = () => no(tx.error);
  });
}

let draftTimer;
function salvarRascunho() {
  if (!cur) return;
  clearTimeout(draftTimer);
  const c = cur;
  const key = draftKey();
  draftTimer = setTimeout(async () => {
    if (cur !== c) return;
    const novos = cur.fotos.filter((f) => f.blob).map((f) => ({ key: f.key, blob: f.blob }));
    const video = cur.video?.blob ? { blob: cur.video.blob, raw: cur.video.raw } : null;
    localStorage.setItem(key, JSON.stringify({
      sha: cur.sha, campos: lerCampos(), fotos: cur.fotos.map((f) => f.path || `novo:${f.key}`), video: cur.video?.path || (video ? 'novo' : ''),
    }));
    try { await idbDo('readwrite', (s) => s.put({ novos, video }, key)); } catch { /* files just won't survive a reload */ }
  }, 400);
}
async function limparRascunho() {
  clearTimeout(draftTimer);
  localStorage.removeItem(draftKey());
  try { await idbDo('readwrite', (s) => s.delete(draftKey())); } catch { /* ignore */ }
}
async function lerRascunho() {
  const raw = localStorage.getItem(draftKey());
  if (!raw) return null;
  const d = JSON.parse(raw);
  let files = { novos: [], video: null };
  try { files = (await idbDo('readonly', (s) => s.get(draftKey()))) || files; } catch { /* ignore */ }
  return { ...d, files };
}

// ---------- Form fields ----------
function lerCampos() {
  const d = {};
  for (const k of FIELDS) d[k] = form.elements[k].value;
  for (const k of CHECKS) d[k] = form.elements[k].checked;
  return d;
}
function porCampos(d) {
  const padrao = { tipo: 'Venda', status: d.vendido ? 'vendido' : 'disponivel' }; // older files only have vendido
  for (const k of FIELDS) form.elements[k].value = d[k] ?? padrao[k] ?? '';
  for (const k of CHECKS) form.elements[k].checked = k === 'publicado' ? d[k] !== false : !!d[k];
}
function dadosParaSalvar() {
  return { ...lerCampos(), fotos: cur.fotos.map((f) => f.path || `novo:${f.key}`), video: cur.video ? cur.video.path || 'novo:video' : '' };
}

// ---------- Photos ----------
let seq = 0;
const novaChave = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

function desenharFotos(doUsuario = true) {
  const ul = $('#fotos');
  ul.innerHTML = '';
  cur.fotos.forEach((f, i) => {
    const li = document.createElement('li');
    li.className = 'foto';
    li.dataset.i = i;
    li.innerHTML = `<img src="${f.url}" alt="Foto ${i + 1}" draggable="false">
      ${i === 0 ? '<span class="selo">Capa</span>' : ''}
      <div class="foto-acts">
        <button type="button" data-a="up" aria-label="Mover foto ${i + 1} para antes" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-a="down" aria-label="Mover foto ${i + 1} para depois" ${i === cur.fotos.length - 1 ? 'disabled' : ''}>↓</button>
        ${i ? `<button type="button" data-a="capa">Tornar capa</button>` : ''}
        <button type="button" data-a="del" aria-label="Remover foto ${i + 1}">✕</button>
      </div>`;
    ul.append(li);
  });
  doUsuario ? mudou() : desenharPrevia();
}
function moverFoto(de, para) {
  if (para < 0 || para >= cur.fotos.length || de === para) return;
  const [f] = cur.fotos.splice(de, 1);
  cur.fotos.splice(para, 0, f);
  desenharFotos();
}
$('#fotos').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b) return;
  const i = Number(b.closest('.foto').dataset.i);
  if (b.dataset.a === 'up') moverFoto(i, i - 1);
  if (b.dataset.a === 'down') moverFoto(i, i + 1);
  if (b.dataset.a === 'capa') moverFoto(i, 0);
  if (b.dataset.a === 'del') { cur.fotos.splice(i, 1); desenharFotos(); }
});
// Touch-friendly drag: long press on a photo, slide over another, release to drop there.
$('#fotos').addEventListener('pointerdown', (e) => {
  const li = e.target.closest('.foto');
  if (!li || e.target.closest('button')) return;
  const de = Number(li.dataset.i);
  let alvo = de;
  let ativo = false;
  const timer = setTimeout(() => { ativo = true; li.classList.add('arrastando'); }, 250);
  const move = (ev) => {
    if (!ativo) return;
    ev.preventDefault();
    const sob = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.foto');
    if (sob) alvo = Number(sob.dataset.i);
  };
  const fim = () => {
    clearTimeout(timer);
    li.classList.remove('arrastando');
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', fim);
    removeEventListener('pointercancel', fim);
    if (ativo) moverFoto(de, alvo);
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', fim);
  addEventListener('pointercancel', fim);
});
$('#add-fotos').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (cur.fotos.length + files.length > 20) { aviso('No máximo 20 fotos por imóvel.', 'erro'); return; }
  aviso('Preparando fotos…');
  for (const file of files) {
    try {
      const blob = await resizePhoto(file);
      cur.fotos.push({ key: novaChave(), blob, url: URL.createObjectURL(blob) });
    } catch {
      aviso(`Não consegui abrir a foto ${file.name}. Tente outra.`, 'erro');
    }
  }
  if ($('#aviso').textContent === 'Preparando fotos…') aviso('');
  desenharFotos();
});

// ---------- Video ----------
function desenharVideo() {
  const box = $('#video-box');
  const v = cur.video;
  $('#video-btn').hidden = !!v && v.status !== 'erro';
  if (!v) { box.innerHTML = ''; return; }
  if (v.status === 'convertendo') {
    box.innerHTML = `<p>Preparando vídeo… <progress max="1" value="${v.progress || 0}"></progress></p>`;
    return;
  }
  const nome = v.path ? v.path.split('/').pop() : `Vídeo novo (${(v.blob.size / 1048576).toFixed(1)} MB)${v.raw ? ' · sem compressão' : ''}`;
  box.innerHTML = `<p class="video-chip">🎬 ${nome} <button type="button" class="link" id="tirar-video">Remover</button></p>`;
  $('#tirar-video').onclick = () => { cur.video = null; desenharVideo(); mudou(); };
}
$('#add-video').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  cur.video = { status: 'convertendo', progress: 0 };
  desenharVideo();
  try {
    const blob = await compressVideo(file, (p) => {
      cur.video.progress = p;
      const pr = $('#video-box progress');
      if (pr) pr.value = p;
    });
    cur.video = { blob, status: 'pronto' };
  } catch (err) {
    if (err.message === 'longo') {
      cur.video = null;
      aviso('Esse vídeo ficou longo demais para o site. Envie um de até 1 minuto.', 'erro');
    } else if (file.size <= VIDEO_FALLBACK_MAX && file.type === 'video/mp4') {
      cur.video = { blob: file, raw: true, status: 'pronto' };
      aviso('Este celular não comprime vídeo; enviaremos o original.');
    } else {
      cur.video = null;
      aviso('Vídeo grande demais (máximo 25 MB) e este celular não consegue comprimir. Envie um mais curto.', 'erro');
    }
  }
  desenharVideo();
  mudou();
});

// ---------- Preview ----------
function desenharPrevia() {
  const f = cur.fotos[0];
  const foto = f ? (f.path ? location.origin + midia(f.path) : f.url) : '';
  // saved videos come from the live site (it serves byte ranges, which iPhone needs); new ones from memory
  const v = cur.video?.status === 'pronto' ? cur.video : null;
  const video = v ? (v.path ? site + v.path : (v.url ||= URL.createObjectURL(v.blob))) : '';
  const d = { ...lerCampos(), area: form.elements.area.value.replace(',', '.') };
  for (const k of ['area', 'quartos', 'suites', 'vagas']) if (d[k] !== '' && !Number.isNaN(Number(d[k]))) d[k] = Number(d[k]);
  const doc = $('#previa').contentDocument;
  if (!doc?.body?.dataset.pronto) {
    $('#previa').srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap" rel="stylesheet">
      <link rel="stylesheet" href="${site}site.css"><style>body{margin:0;padding:12px;background:var(--sc-canvas,#f7f4ee)}.prop{width:100%;max-width:22rem}.prop-media{max-height:none}.lab-sold{text-transform:uppercase;letter-spacing:.08em}</style>
      </head><body data-pronto="1"><div id="c">${cardHTML(d, foto, video)}</div></body></html>`;
    return;
  }
  doc.getElementById('c').innerHTML = cardHTML(d, foto, video);
}
$('#previa').addEventListener('load', () => {
  const doc = $('#previa').contentDocument;
  const fit = () => { $('#previa').style.height = `${doc.documentElement.scrollHeight}px`; };
  fit();
  doc.querySelectorAll('img').forEach((i) => i.addEventListener('load', fit));
  doc.querySelectorAll('video').forEach((v) => v.addEventListener('loadeddata', fit));
  setTimeout(fit, 600);
});

function mudou() {
  desenharPrevia();
  salvarRascunho();
}
form.addEventListener('input', (e) => { e.target.classList.remove('preenchido'); mudou(); });

// ---------- WhatsApp paste ----------
$('#colar').addEventListener('click', () => { $('#texto-zap').value = ''; $('#dlg-colar').showModal(); });
$('#dlg-colar').addEventListener('close', () => {
  if ($('#dlg-colar').returnValue !== 'ok') return;
  const achou = parseWhatsApp($('#texto-zap').value);
  const nomes = Object.keys(achou);
  if (!nomes.length) { aviso('Não achei valor nem medidas nesse texto. Preencha à mão.', 'erro'); return; }
  for (const k of nomes) {
    form.elements[k].value = achou[k];
    form.elements[k].classList.add('preenchido');
  }
  aviso(`Preenchi ${nomes.length} campo(s). Confira os destacados.`);
  mudou();
});

// ---------- Save / delete ----------
function mostrarErros(lista) {
  $('#erros').innerHTML = lista.map((e) => `<li>${e.replace(/</g, '&lt;')}</li>`).join('');
}
async function enviarBlob(blob, tipo, rotulo) {
  aviso(`Enviando ${rotulo}…`);
  const body = await toBlobBody(blob);
  const { sha } = await api('POST', '/api/blob', body, { 'X-Tipo': tipo, 'Content-Type': 'application/json' });
  return sha;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (salvando) return;
  const d = dadosParaSalvar();
  const faltam = [];
  if (!d.titulo.trim()) faltam.push('Escreva o nome do imóvel.');
  if (!d.preco.trim()) faltam.push('Escreva o valor (ou "Consulte").');
  if (!cur.fotos.length) faltam.push('Envie ao menos uma foto.');
  if (cur.video?.status === 'convertendo') faltam.push('Espere o vídeo terminar de preparar.');
  mostrarErros(faltam);
  if (faltam.length) { $('#erros').scrollIntoView({ block: 'center' }); return; }

  salvando = true;
  $('#salvar').disabled = true;
  try {
    const novas = [];
    const novasFotos = cur.fotos.filter((f) => f.blob);
    for (const [n, f] of novasFotos.entries()) {
      novas.push({ sha: await enviarBlob(f.blob, 'foto', `foto ${n + 1} de ${novasFotos.length}`), tipo: 'foto', ext: 'jpg', ref: `novo:${f.key}` });
    }
    if (cur.video?.blob) novas.push({ sha: await enviarBlob(cur.video.blob, 'video', 'vídeo'), tipo: 'video', ext: 'mp4', ref: 'novo:video' });
    aviso('Salvando…');
    const r = cur.slug
      ? await apiJSON('PUT', `/api/imoveis/${cur.slug}`, { shaBase: cur.sha, dados: d, novas })
      : await apiJSON('POST', '/api/imoveis', { dados: d, novas });
    await limparRascunho();
    const alvo = `#/editar/${r.slug}`;
    if (location.hash === alvo) await carregarForm(r.slug); else location.hash = alvo;
    acompanharPublicacao();
  } catch (err) {
    mostrarErros(err.erros || []);
    aviso(err.erro || 'Não salvou. Tente de novo em instantes.', 'erro');
  } finally {
    salvando = false;
    $('#salvar').disabled = false;
  }
});

$('#excluir').addEventListener('click', () => { $('#conf-excluir').value = ''; $('#dlg-excluir').showModal(); });
$('#dlg-excluir').addEventListener('close', async () => {
  if ($('#dlg-excluir').returnValue !== 'ok') return;
  if ($('#conf-excluir').value.trim().toUpperCase() !== 'EXCLUIR') { aviso('Não excluí: a confirmação não bateu.', 'erro'); return; }
  try {
    aviso('Excluindo…');
    await api('DELETE', `/api/imoveis/${cur.slug}?sha=${encodeURIComponent(cur.sha)}`);
    await limparRascunho();
    location.hash = '#/';
    acompanharPublicacao('Excluído.');
  } catch (err) {
    aviso(err.erro || 'Não excluiu. Tente de novo.', 'erro');
  }
});

let statusTimer;
function acompanharPublicacao(prefixo = 'Salvo.') {
  clearInterval(statusTimer);
  aviso(`${prefixo} O site atualiza em cerca de 1 a 2 minutos.`, 'ok');
  const inicio = Date.now();
  statusTimer = setInterval(async () => {
    try {
      const s = await api('GET', '/api/status');
      if (s?.status === 'completed' && Date.now() - inicio > 20000) {
        clearInterval(statusTimer);
        aviso(s.conclusion === 'success' ? `${prefixo} Já está no site.` : `${prefixo} O site não conseguiu atualizar. Avise o Wadrian.`, s.conclusion === 'success' ? 'ok' : 'erro');
      }
    } catch { /* keep the last message */ }
    if (Date.now() - inicio > 10 * 60000) clearInterval(statusTimer);
  }, 10000);
}

// ---------- Views ----------
function estado(i) {
  const st = i.dados.status || (i.dados.vendido ? 'vendido' : 'disponivel');
  if (st === 'vendido') return ['vendido', 'Vendido'];
  if (st === 'reservado') return ['reservado', 'Reservado'];
  if (i.dados.publicado === false) return ['escondido', 'Escondido'];
  return ['no-site', 'No site'];
}
function contagem(slug) {
  const n = numeros[slug];
  if (!n) return '';
  const partes = [[n.visita, 'visita', 'visitas'], [n.whatsapp, 'WhatsApp', 'WhatsApp'], [n.compartilhar, 'envio', 'envios']]
    .filter(([v]) => v).map(([v, um, varios]) => `${v} ${v === 1 ? um : varios}`);
  return partes.length ? `<small class="item-num" title="Últimos 30 dias">${partes.join(' · ')}</small>` : '';
}
function desenharLista() {
  const q = $('#busca').value.trim().toLowerCase();
  const t = $('#f-tipo').value;
  const s = $('#f-estado').value;
  const itens = lista
    .filter((i) => !q || `${i.dados.codigo || ''} ${i.dados.titulo} ${i.dados.local}`.toLowerCase().includes(q))
    .filter((i) => !t || i.dados.tipo === t)
    .filter((i) => !s || estado(i)[0] === s)
    .sort((a, b) => (a.dados.ordem ?? 99) - (b.dados.ordem ?? 99) || String(a.dados.titulo).localeCompare(b.dados.titulo));
  $('#lista').innerHTML = itens.map((i) => {
    const [cls, rot] = estado(i);
    const capa = i.dados.fotos?.[0];
    const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    return `<li><a href="#/editar/${i.slug}" class="item">
      ${capa ? `<img src="${site}og/${i.slug}.jpg" data-alt="${midia(capa)}" alt="" loading="lazy">` : '<span class="sem-foto"></span>'}
      <span class="item-txt">${i.dados.codigo ? `<span class="item-cod">${esc(i.dados.codigo)}</span>` : ''}<b>${esc(i.dados.titulo)}</b><small>${esc(i.dados.tipo)} · ${esc(i.dados.preco)}</small>${contagem(i.slug)}</span>
      <span class="tag tag--${cls}">${rot}</span></a></li>`;
  }).join('');
  $('#vazio').hidden = itens.length > 0;
  // New listings have no og image until the site rebuilds; fall back to the repo (costs a GitHub API call).
  $('#lista').querySelectorAll('img[data-alt]').forEach((img) => img.addEventListener('error', () => { img.src = img.dataset.alt; img.removeAttribute('data-alt'); }, { once: true }));
}
['#busca', '#f-tipo', '#f-estado'].forEach((s) => $(s).addEventListener('input', desenharLista));

async function carregarLista() {
  try {
    [lista, numeros] = await Promise.all([api('GET', '/api/imoveis'), api('GET', '/api/estatisticas').catch(() => ({}))]);
    desenharLista();
  } catch (err) {
    if (err.status === 401) return;
    aviso(err.erro || 'Não consegui carregar os imóveis.', 'erro');
  }
}

async function carregarForm(slug) {
  mostrarErros([]);
  let base = { slug: null, sha: '', dados: { tipo: 'Venda', publicado: true } };
  const copia = !slug && sessionStorage.getItem('duplicar');
  if (copia) { sessionStorage.removeItem('duplicar'); base.dados = JSON.parse(copia); }
  if (slug) {
    try { base = await api('GET', `/api/imoveis/${slug}`); } catch (err) { if (err.status === 401) return; aviso(err.erro || 'Imóvel não encontrado.', 'erro'); location.hash = '#/'; return; }
  }
  cur = {
    slug: base.slug, sha: base.sha,
    fotos: (base.dados.fotos || []).map((p) => ({ key: novaChave(), path: p, url: midia(p) })),
    video: base.dados.video ? { path: base.dados.video, status: 'pronto' } : null,
  };
  porCampos(base.dados);
  $('#form-titulo').textContent = slug ? `Editar imóvel${base.dados.codigo ? ` · ${base.dados.codigo}` : ''}` : copia ? 'Novo imóvel (cópia)' : 'Novo imóvel';
  $('#excluir').hidden = !slug;
  $('#duplicar').hidden = !slug;
  $('#rascunho').hidden = true;

  const r = copia ? null : await lerRascunho(); // a copy starts clean (an unsaved "novo" draft was confirmed away first)
  if (r) {
    if (slug && r.sha !== base.sha) aviso('Este imóvel mudou desde o seu rascunho. Confira antes de salvar.', 'erro');
    porCampos(r.campos);
    const porChave = new Map((r.files.novos || []).map((n) => [n.key, n.blob]));
    cur.fotos = r.fotos.map((p) => {
      if (!p.startsWith('novo:')) return { key: novaChave(), path: p, url: midia(p) };
      const blob = porChave.get(p.slice(5));
      return blob ? { key: p.slice(5), blob, url: URL.createObjectURL(blob) } : null;
    }).filter(Boolean);
    cur.video = r.video === 'novo' && r.files.video ? { ...r.files.video, status: 'pronto' } : r.video ? { path: r.video, status: 'pronto' } : null;
    $('#rascunho').hidden = false;
  }
  desenharFotos(false);
  desenharVideo();
}
// Duplicate: same data and photos (shared files are safe: delete keeps media another listing uses), as a new draft.
$('#duplicar').addEventListener('click', () => {
  if (localStorage.getItem('rascunho:novo') && !confirm('Você tem um cadastro novo não salvo. Substituir pela cópia deste imóvel?')) return;
  localStorage.removeItem('rascunho:novo');
  const d = { ...lerCampos(), fotos: cur.fotos.filter((f) => f.path).map((f) => f.path), video: cur.video?.path || '' };
  Object.assign(d, { titulo: `${d.titulo} (cópia)`, publicado: false, status: 'disponivel' });
  sessionStorage.setItem('duplicar', JSON.stringify(d));
  location.hash = '#/novo';
});
$('#descartar').addEventListener('click', async () => { await limparRascunho(); await carregarForm(cur.slug); });

function mostrarLogin() {
  for (const v of ['#lista-view', '#form-view', '#novo']) $(v).hidden = true;
  $('#login-view').hidden = false;
  aviso('');
}
$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  $('#entrar').disabled = true;
  try {
    await apiJSON('POST', '/api/entrar', { email: f.email.value, senha: f.senha.value });
    f.senha.value = '';
    $('#login-view').hidden = true;
    await rota();
  } catch (err) {
    aviso(err.erro || 'Não consegui entrar. Tente de novo.', 'erro');
  } finally {
    $('#entrar').disabled = false;
  }
});
$('#sair').addEventListener('click', async () => {
  try { await api('POST', '/api/sair'); } catch { /* cookie is cleared anyway */ }
  mostrarLogin();
});

async function rota() {
  const h = location.hash || '#/';
  const ed = h.match(/^#\/editar\/([a-z0-9-]+)$/);
  const form = h === '#/novo' || ed;
  $('#login-view').hidden = true;
  $('#lista-view').hidden = !!form;
  $('#form-view').hidden = !form;
  $('#novo').hidden = !!form;
  if (Date.now() - avisoEm > 1500) aviso(''); // keep a message set just before this navigation
  if (form) { scrollTo(0, 0); await carregarForm(ed ? ed[1] : null); } else { cur = null; await carregarLista(); }
}

addEventListener('hashchange', rota);
addEventListener('beforeunload', (e) => { if (salvando) e.preventDefault(); });
api('GET', '/api/config').then((c) => { site = c.site_url; }).catch(() => {}).finally(rota);
