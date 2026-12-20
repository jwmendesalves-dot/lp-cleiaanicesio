// Start the scroll engine (acts, pan rail, parallax, reveals, counters)
window.ScrollCraft && ScrollCraft.mount(document.body);

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const WA = '5565999457413';

// Bar compacts once the reader is past the top
const bar = document.querySelector('[data-bar]');
const onScroll = () => bar.classList.toggle('is-compact', scrollY > 40);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

// Showroom: arrival order for the staggered settle, and type filters
const props = [...document.querySelectorAll('#rail .prop')];
props.forEach((p, k) => p.style.setProperty('--k', k));
document.querySelectorAll('.chips').forEach(group => group.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  let k = 0;
  props.forEach(p => { p.hidden = !!b.dataset.f && p.dataset.tipo !== b.dataset.f; if (!p.hidden) p.style.setProperty('--k', k++); });
  if (rail) { rail.scrollTo({ left: 0 }); arrows(); }
}));

// Showroom rail: drag with the mouse (touch scrolls natively), arrows step one card
const rail = document.getElementById('rail');
const arrows = () => {
  if (!rail) return;
  const max = rail.scrollWidth - rail.clientWidth - 2;
  document.querySelectorAll('[data-rail]').forEach(b => b.disabled = b.dataset.rail < 0 ? rail.scrollLeft <= 2 : rail.scrollLeft >= max);
};
if (rail) {
  let x0 = 0, s0 = 0, moved = false, down = false;
  rail.addEventListener('pointerdown', ev => {
    if (ev.pointerType !== 'mouse' || ev.button) return;
    down = true; moved = false; x0 = ev.clientX; s0 = rail.scrollLeft;
  });
  addEventListener('pointermove', ev => {
    if (!down) return;
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) > 5) { moved = true; rail.classList.add('is-drag'); }
    if (moved) rail.scrollLeft = s0 - dx;
  });
  addEventListener('pointerup', () => {
    if (!down) return; down = false;
    if (!moved) return;
    rail.classList.remove('is-drag');
    // land on the nearest card once the drag ends
    const card = [...rail.children].filter(c => !c.hidden).reduce((a, c) => Math.abs(c.offsetLeft - rail.offsetLeft - rail.scrollLeft) < Math.abs(a.offsetLeft - rail.offsetLeft - rail.scrollLeft) ? c : a);
    rail.scrollTo({ left: card.offsetLeft - rail.offsetLeft - parseFloat(getComputedStyle(rail).paddingLeft), behavior: reduce ? 'auto' : 'smooth' });
  });
  rail.addEventListener('click', ev => { if (moved) { ev.preventDefault(); ev.stopPropagation(); moved = false; } }, true);
  document.querySelectorAll('[data-rail]').forEach(b => b.addEventListener('click', () => {
    const step = (rail.querySelector('.prop:not([hidden])')?.offsetWidth || 300) + 32;
    rail.scrollBy({ left: step * b.dataset.rail, behavior: reduce ? 'auto' : 'smooth' });
  }));
  rail.addEventListener('scroll', arrows, { passive: true });
  addEventListener('resize', arrows); arrows();
}

// Property videos load and play only while on screen
const vio = new IntersectionObserver(es => es.forEach(({ target: v, isIntersecting }) => {
  if (isIntersecting) { if (!v.src && v.dataset.src) v.src = v.dataset.src; if (!reduce) v.play().catch(() => {}); }
  else v.pause();
}), { rootMargin: '150px' });
document.querySelectorAll('video[data-src]').forEach(v => vio.observe(v));

// Signature: preview the exact WhatsApp card the client receives, then send it
const dlg = document.getElementById('share');
if (dlg) {
  const $ = s => dlg.querySelector(s);
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-share]'); if (!t) return;
    const { url, title, price, desc, img } = t.dataset;
    const text = `${title} · ${price}\n${url}`;
    $('[data-s-img]').src = img;
    $('[data-s-title]').textContent = `${title} · ${price}`;
    $('[data-s-desc]').textContent = desc;
    $('[data-s-host]').textContent = new URL(url).host;
    $('[data-s-text]').textContent = text;
    $('[data-s-send]').href = 'https://wa.me/?text=' + encodeURIComponent(text);
    $('[data-s-copy]').textContent = 'Copiar link';
    $('[data-s-copy]').dataset.url = url;
    dlg.showModal();
  });
  $('[data-s-copy]').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText(e.currentTarget.dataset.url); e.currentTarget.textContent = 'Link copiado'; }
    catch (_) { window.prompt('Copie o link:', e.currentTarget.dataset.url); }
  });
  $('[data-s-close]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', ev => { if (ev.target === dlg) dlg.close(); });
}

// Gallery lightbox (property pages)
const lb = document.getElementById('lb');
if (lb) {
  const fotos = JSON.parse(lb.dataset.fotos), img = lb.querySelector('img'), count = lb.querySelector('.lb-count');
  let at = 0;
  const show = k => { at = (k + fotos.length) % fotos.length; img.src = fotos[at]; count.textContent = `${at + 1} de ${fotos.length}`; };
  document.querySelectorAll('.ph').forEach(p => p.addEventListener('click', () => { show(+p.dataset.i); lb.showModal(); }));
  lb.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => show(at + +b.dataset.step)));
  lb.querySelector('.lb-x').addEventListener('click', () => lb.close());
  lb.addEventListener('click', ev => { if (ev.target === lb) lb.close(); });
  lb.addEventListener('keydown', ev => { if (ev.key === 'ArrowRight') show(at + 1); if (ev.key === 'ArrowLeft') show(at - 1); });
  let tx = 0; // swipe between photos on touch screens
  lb.addEventListener('touchstart', ev => { tx = ev.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', ev => { const dx = ev.changedTouches[0].clientX - tx; if (Math.abs(dx) > 50) show(at + (dx < 0 ? 1 : -1)); });
}

// Leaving the page (pointer heads to the tab bar, or 40 s idle on a phone): one invite to talk, once per visit
const exit = document.getElementById('exit');
if (exit) {
  const show = () => {
    if (sessionStorage.getItem('exitShown') || document.querySelector('dialog[open]')) return;
    sessionStorage.setItem('exitShown', '1'); exit.showModal();
  };
  if (!sessionStorage.getItem('exitShown')) {
    document.addEventListener('mouseout', ev => { if (!ev.relatedTarget && ev.clientY <= 0) show(); });
    if (matchMedia('(pointer:coarse)').matches) setTimeout(show, 40000);
  }
  exit.querySelector('[data-x-close]').addEventListener('click', () => exit.close());
  exit.querySelector('[data-x-go]').addEventListener('click', () => exit.close());
  exit.addEventListener('click', ev => { if (ev.target === exit) exit.close(); });
  // "Quero receber um contato": name + phone, delivered to Cléia's WhatsApp
  const xb = exit.querySelector('[data-x-form]'), xf = document.getElementById('exit-f');
  xb.addEventListener('click', () => { xf.hidden = false; xb.hidden = true; xf.nome.focus(); });
  xf.ok.addEventListener('change', () => xf.ok.removeAttribute('aria-invalid'));
  xf.addEventListener('submit', ev => {
    ev.preventDefault();
    const bad = [xf.nome, xf.tel, xf.ok].find(i => (i.type === 'checkbox' ? !i.checked : !i.value.trim()) || (i === xf.tel && i.value.replace(/\D/g, '').length < 10));
    [xf.nome, xf.tel, xf.ok].forEach(i => i === bad ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'));
    if (bad) { bad.focus(); return; }
    const msg = `Olá, Cléia! Vim pelo seu site e quero receber um contato. Nome: ${xf.nome.value.trim()}. Telefone: ${xf.tel.value.trim()}. Quero: ${xf.obj.value}. Autorizo o contato.`;
    window.open(`https://wa.me/${WA}?text=` + encodeURIComponent(msg), '_blank', 'noopener');
    exit.close();
  });
}

// Sell form -> WhatsApp
const fv = document.getElementById('fv');
if (fv) fv.addEventListener('submit', ev => {
  ev.preventDefault();
  const d = new FormData(fv), nome = fv.nome;
  if (!d.get('nome').trim()) { nome.setAttribute('aria-invalid', 'true'); nome.focus(); return; }
  nome.removeAttribute('aria-invalid');
  const onde = d.get('onde').trim(), valor = d.get('valor').trim();
  const msg = `Olá, Cléia! Sou ${d.get('nome').trim()} e quero vender meu imóvel: ${d.get('tipo').toLowerCase()}` +
    (onde ? `, em ${onde}` : '') + (valor ? `. Valor que imagino: ${valor}` : '') + '. Pode me ajudar?';
  window.open(`https://wa.me/${WA}?text=` + encodeURIComponent(msg), '_blank', 'noopener');
});

// Contact form -> WhatsApp
const form = document.getElementById('f');
if (form) form.addEventListener('change', e => e.target.removeAttribute('aria-invalid'));
if (form) form.addEventListener('submit', ev => {
  ev.preventDefault();
  const d = new FormData(form);
  const bad = [form.tipo, form.faixa, form.nome].filter(el => !(d.get(el.name) || '').trim());
  [form.tipo, form.faixa, form.nome].forEach(el => bad.includes(el) ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid'));
  if (bad.length) { bad[0].focus(); return; }
  const msg = `Olá, Cléia! Sou ${d.get('nome').trim()}. Quero ${d.get('obj')}: ${d.get('tipo').toLowerCase()}, faixa ${d.get('faixa')}. Pode me mostrar opções?`;
  window.open(`https://wa.me/${WA}?text=` + encodeURIComponent(msg), '_blank', 'noopener');
});

// Visit and click counters for the listings panel: no cookie, no personal data, never blocks the page.
(() => {
  const URL_EVENTO = 'https://cleia-painel.jwmendesalves.workers.dev/api/evento';
  const enviar = (slug, tipo) => { try { navigator.sendBeacon(URL_EVENTO, JSON.stringify({ slug, tipo })); } catch {} };
  const pagina = document.body.dataset.slug;
  if (pagina) enviar(pagina, 'visita');
  document.addEventListener('click', (e) => {
    const alvo = e.target.closest('a[href*="wa.me"], [data-share]');
    const slug = alvo && (alvo.closest('[data-slug]')?.dataset.slug || pagina);
    if (slug) enviar(slug, alvo.matches('[data-share]') ? 'compartilhar' : 'whatsapp');
  }, true);
})();
