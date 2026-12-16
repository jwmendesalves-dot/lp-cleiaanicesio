import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardHTML, medidas } from '../public/card.js';

const d = { titulo: 'A', tipo: 'Venda', local: 'X', preco: 'R$ 1', area: 160, quartos: 1, suites: 2, vagas: 3 };

test('card shows first three measures and price like build.py', () => {
  const h = cardHTML(d, 'f.jpg');
  assert.match(h, /160 m² · 1 quarto · 2 suítes/);
  assert.doesNotMatch(h, /3 vagas/);
  assert.match(h, /<p class="lab-price">R\$ 1<\/p>/);
  assert.match(h, /<p class="lab-kind">Venda · X<\/p>/);
  assert.match(h, /data-share/);
});
test('measures follow build.py medidas()', () => {
  assert.deepEqual(medidas({ area: 1500, vagas: 1, extra: ' Piscina ' }), ['1.500 m²', '1 vaga', 'Piscina']);
});
test('old price is struck through', () => {
  assert.match(cardHTML({ ...d, preco_antigo: 'R$ 2' }, 'f'), /<s>R\$ 2<\/s>R\$ 1/);
});
test('sold card shows Vendido, hides price and share', () => {
  const h = cardHTML({ ...d, vendido: true, preco_antigo: 'R$ 2' }, 'f.jpg');
  assert.match(h, /<p class="lab-price lab-sold">Vendido<\/p>/);
  assert.doesNotMatch(h, /R\$ 1|R\$ 2/);
  assert.doesNotMatch(h, /data-share/);
});
test('text is escaped', () => {
  assert.match(cardHTML({ ...d, titulo: '<b>x</b>' }, 'f'), /&lt;b&gt;x&lt;\/b&gt;/);
});
