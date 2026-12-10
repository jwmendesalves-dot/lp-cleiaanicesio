const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 820px)');

// Scroll-driven acts: each [data-scroll] section gets --p from 0 (top reaches viewport top) to 1 (bottom reaches viewport bottom)
const acts = [...document.querySelectorAll('[data-scroll]')];
const vit = document.querySelector('.vitrine'), track = document.getElementById('row');
function sizeVitrine() {
  if (!vit || !track) return;
  if (mobile.matches || reduce) { vit.style.height = ''; return; }
  const tw = Math.max(0, track.scrollWidth - innerWidth);
  vit.style.setProperty('--tw', tw + 'px');
  vit.style.height = (innerHeight + tw) + 'px';  // one pixel of vertical scroll moves the row one pixel sideways
}
let ticking = false;
function update() {
  ticking = false;
  for (const s of acts) {
    const r = s.getBoundingClientRect(), span = r.height - innerHeight;
    const p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
    s.style.setProperty('--p', p.toFixed(4));
  }
}
if (!reduce) {
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', () => { sizeVitrine(); update(); });
  addEventListener('load', () => { sizeVitrine(); update(); });
  sizeVitrine(); update();
}

// Videos: load and play only while on screen
const vio = new IntersectionObserver(es => es.forEach(({ target: v, isIntersecting }) => {
  if (isIntersecting) {
    if (!v.src && v.dataset.src) v.src = v.dataset.src;
    if (!reduce) v.play().catch(() => {});
  } else v.pause();
}), { rootMargin: '200px' });
document.querySelectorAll('video[data-src]').forEach(v => vio.observe(v));

// Reveal on scroll
const rio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('on'); rio.unobserve(e.target); } }), { threshold: .15 });
document.querySelectorAll('.rv').forEach(el => rio.observe(el));

// Contact form: builds the WhatsApp message
const form = document.getElementById('f');
if (form) form.addEventListener('submit', ev => {
  ev.preventDefault();
  const d = new FormData(form), nome = form.nome;
  if (!d.get('nome').trim()) { nome.setAttribute('aria-invalid', 'true'); nome.focus(); return; }
  nome.removeAttribute('aria-invalid');
  const msg = `Olá, Cléia! Sou ${d.get('nome').trim()}. Quero ${d.get('obj')}: ${d.get('tipo').toLowerCase()}, faixa ${d.get('faixa')}. Pode me mostrar opções?`;
  window.open('https://wa.me/5565999457413?text=' + encodeURIComponent(msg), '_blank', 'noopener');
});

// Share this property (native share sheet, or copy the link)
const share = document.getElementById('share');
if (share) share.addEventListener('click', async () => {
  const { url, title } = share.dataset;
  if (navigator.share) { try { await navigator.share({ title, url }); } catch (_) {} return; }
  try { await navigator.clipboard.writeText(url); share.textContent = 'Link copiado'; }
  catch (_) { window.prompt('Copie o link:', url); }
});

// Gallery lightbox
const lb = document.getElementById('lb');
if (lb) {
  document.querySelectorAll('.ph').forEach(p => p.addEventListener('click', () => { lb.querySelector('img').src = p.dataset.src; lb.showModal(); }));
  lb.addEventListener('click', ev => { if (ev.target === lb || ev.target.tagName === 'BUTTON') lb.close(); });
}
