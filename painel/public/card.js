// Mirrors build.py card()/label()/medidas()/faixa() so the preview matches the site. Keep in sync.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v) => (v === '' || v == null ? '' : typeof v === 'number' ? v.toLocaleString('pt-BR') : String(v).trim());

export function medidas(i) {
  const out = [];
  if (num(i.area)) out.push({ k: 'area', t: `${num(i.area)} m²` });
  for (const [k, one, many] of [['quartos', 'quarto', 'quartos'], ['suites', 'suíte', 'suítes'], ['vagas', 'vaga', 'vagas'], ['banheiros', 'banheiro', 'banheiros']]) {
    const n = num(i[k]);
    if (n && n !== '0') out.push({ k, t: `${n} ${n === '1' ? one : many}` });
  }
  if ((i.extra || '').trim()) out.push({ k: 'extra', t: i.extra.trim() });
  return out;
}

// área, quartos, suítes and vagas always together; the destaque only takes a free 4th slot
const linhaCard = (i) => {
  const m = medidas(i);
  return [...m.filter((x) => ['area', 'quartos', 'suites', 'vagas'].includes(x.k)), ...m.filter((x) => x.k === 'extra')].slice(0, 4).map((x) => x.t).join(' · ');
};

// Cover like build.py's media(): the video (muted loop) with the first photo as poster, else the photo.
export function cardHTML(i, foto, video = '') {
  const st = i.status || (i.vendido ? 'vendido' : 'disponivel');
  const preco = st === 'vendido'
    ? '<p class="lab-price lab-sold">Vendido</p>'
    : `<p class="lab-price">${i.preco_antigo ? `<s>${esc(i.preco_antigo)}</s>` : ''}${esc(i.preco)}</p>`;
  const faixa = st === 'vendido' || st === 'reservado' ? `<span class="faixa faixa--${st}">${st === 'vendido' ? 'Vendido' : 'Reservado'}</span>` : '';
  const acts = st === 'vendido' ? '' : '<span class="link link--quiet">WhatsApp</span><span class="link link--quiet">Enviar a um cliente</span>';
  const ref = i.codigo ? `${esc(i.codigo)} · ` : '';
  return `<article class="prop" data-tipo="${esc(i.tipo)}">
  <span class="prop-media">${video ? `<video src="${esc(video)}" poster="${esc(foto)}" muted loop playsinline autoplay></video>` : foto ? `<img src="${esc(foto)}" alt="">` : ''}${faixa}</span>
  <div class="prop-label"><p class="lab-kind">${ref}${esc(i.tipo)} · ${esc(i.local)}</p><h3 class="lab-title">${esc(i.titulo)}</h3><p class="lab-meas">${esc(linhaCard(i))}</p>${preco}</div>
  <div class="prop-acts"><span class="link">Ver imóvel</span>${acts}</div>
</article>`;
}
