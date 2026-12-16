// Mirrors build.py card()/label()/medidas() so the preview matches the site. Keep in sync.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v) => (v === '' || v == null ? '' : typeof v === 'number' ? v.toLocaleString('pt-BR') : String(v).trim());

export function medidas(i) {
  const out = [];
  if (num(i.area)) out.push(`${num(i.area)} m²`);
  for (const [k, one, many] of [['quartos', 'quarto', 'quartos'], ['suites', 'suíte', 'suítes'], ['vagas', 'vaga', 'vagas']]) {
    const n = num(i[k]);
    if (n && n !== '0') out.push(`${n} ${n === '1' ? one : many}`);
  }
  if ((i.extra || '').trim()) out.push(i.extra.trim());
  return out;
}

export function cardHTML(i, foto) {
  const preco = i.vendido
    ? '<p class="lab-price lab-sold">Vendido</p>'
    : `<p class="lab-price">${i.preco_antigo ? `<s>${esc(i.preco_antigo)}</s>` : ''}${esc(i.preco)}</p>`;
  const share = i.vendido ? '' : '<button type="button" class="link link--quiet" data-share tabindex="-1">Enviar a um cliente</button>';
  return `<article class="prop" data-tipo="${esc(i.tipo)}">
  <span class="prop-media">${foto ? `<img src="${esc(foto)}" alt="">` : ''}</span>
  <div class="prop-label"><p class="lab-kind">${esc(i.tipo)} · ${esc(i.local)}</p><h3 class="lab-title">${esc(i.titulo)}</h3><p class="lab-meas">${esc(medidas(i).slice(0, 3).join(' · '))}</p>${preco}</div>
  <div class="prop-acts"><span class="link">Ver imóvel</span>${share}</div>
</article>`;
}
