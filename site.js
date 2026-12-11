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
  dispatchEvent(new Event('resize')); // the engine re-measures the rail's travel
}));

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
  document.querySelectorAll('.ph').forEach(p => p.addEventListener('click', () => { lb.querySelector('img').src = p.dataset.src; lb.showModal(); }));
  lb.addEventListener('click', ev => { if (ev.target === lb || ev.target.tagName === 'BUTTON') lb.close(); });
}

// Contact form -> WhatsApp
const form = document.getElementById('f');
if (form) form.addEventListener('submit', ev => {
  ev.preventDefault();
  const d = new FormData(form), nome = form.nome;
  if (!d.get('nome').trim()) { nome.setAttribute('aria-invalid', 'true'); nome.focus(); return; }
  nome.removeAttribute('aria-invalid');
  const msg = `Olá, Cléia! Sou ${d.get('nome').trim()}. Quero ${d.get('obj')}: ${d.get('tipo').toLowerCase()}, faixa ${d.get('faixa')}. Pode me mostrar opções?`;
  window.open(`https://wa.me/${WA}?text=` + encodeURIComponent(msg), '_blank', 'noopener');
});
