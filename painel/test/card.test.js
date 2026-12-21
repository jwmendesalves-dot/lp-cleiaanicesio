import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardHTML, medidas } from '../public/card.js';

const d = { titulo: 'A', tipo: 'Venda', local: 'X', preco: 'R$ 1', area: 160, quartos: 1, suites: 2, vagas: 3 };

test('card shows the four measures and price like build.py', () => {
  const h = cardHTML(d, 'f.jpg');
  assert.match(h, /160 m² · 1 quarto · 2 suítes · 3 vagas/);
  assert.match(h, /<p class="lab-price">R\$ 1<\/p>/);
  assert.match(h, /<p class="lab-kind">Venda · X<\/p>/);
  assert.match(h, /Enviar a um cliente/);
});
test('measures follow build.py medidas()', () => {
  assert.deepEqual(medidas({ area: 1500, vagas: 1, banheiros: 2, extra: ' Piscina ' }).map((x) => x.t), ['1.500 m²', '1 vaga', '2 banheiros', 'Piscina']);
});
test('old price is struck through', () => {
  assert.match(cardHTML({ ...d, preco_antigo: 'R$ 2' }, 'f'), /<s>R\$ 2<\/s>R\$ 1/);
});
test('sold card shows Vendido, hides price and share', () => {
  const h = cardHTML({ ...d, vendido: true, preco_antigo: 'R$ 2' }, 'f.jpg');
  assert.match(h, /<p class="lab-price lab-sold">Vendido<\/p>/);
  assert.doesNotMatch(h, /R\$ 1|R\$ 2/);
  assert.doesNotMatch(h, /Enviar a um cliente/);
});
test('text is escaped', () => {
  assert.match(cardHTML({ ...d, titulo: '<b>x</b>' }, 'f'), /&lt;b&gt;x&lt;\/b&gt;/);
});

test('card shows the four measures together, code, ribbon and WhatsApp like build.py', () => {
  const d4 = { ...d, quartos: 4, suites: 3, vagas: 2, extra: 'Placas', codigo: 'CA-002' };
  const h = cardHTML(d4, 'f');
  assert.match(h, /160 m² · 4 quartos · 3 suítes · 2 vagas/);
  assert.doesNotMatch(h, /Placas/);
  assert.match(h, /CA-002 · Venda/);
  assert.match(h, /WhatsApp/);
  assert.match(cardHTML({ ...d4, status: 'reservado' }, 'f'), /class="faixa faixa--reservado">Reservado/);
  const v = cardHTML({ ...d4, status: 'vendido' }, 'f');
  assert.match(v, /faixa--vendido/);
  assert.doesNotMatch(v, /WhatsApp/);
});

test('card cover is the video (muted, looping, autoplay) with the photo as poster, like the site', () => {
  const h = cardHTML(d, 'f.jpg', 'v.mp4');
  assert.match(h, /<video [^>]*src="v\.mp4"/);
  assert.match(h, /<video [^>]*poster="f\.jpg"/);
  for (const a of ['muted', 'loop', 'playsinline', 'autoplay']) assert.match(h, new RegExp(`<video [^>]*\\b${a}\\b`));
  assert.doesNotMatch(h, /<img/);
  assert.match(cardHTML(d, 'f.jpg', ''), /<img src="f\.jpg"/);
});
