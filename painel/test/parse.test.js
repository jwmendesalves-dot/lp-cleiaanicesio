import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWhatsApp } from '../public/parse.js';

test('full listing text', () => {
  assert.deepEqual(parseWhatsApp('Casa 3 quartos sendo 2 suítes, 160m², 2 vagas. R$ 980.000'),
    { preco: 'R$ 980.000', area: 160, quartos: 3, suites: 2, vagas: 2 });
});
test('price forms', () => {
  assert.equal(parseWhatsApp('valor 980 mil').preco, 'R$ 980.000');
  assert.equal(parseWhatsApp('R$ 1,2 milhão').preco, 'R$ 1.200.000');
  assert.equal(parseWhatsApp('por 980k').preco, 'R$ 980.000');
  assert.equal(parseWhatsApp('R$980.000,00').preco, 'R$ 980.000');
  assert.equal(parseWhatsApp('aluguel R$ 4.500').preco, 'R$ 4.500');
});
test('area and room synonyms', () => {
  const r = parseWhatsApp('3 qts, 160 metros, 2 garagens, 1 suite');
  assert.equal(r.area, 160); assert.equal(r.quartos, 3); assert.equal(r.vagas, 2); assert.equal(r.suites, 1);
  assert.equal(parseWhatsApp('4 dormitórios').quartos, 4);
  assert.equal(parseWhatsApp('área de 1.200 m2').area, 1200);
});
test('two prices: last is preco, first is preco_antigo', () => {
  assert.deepEqual(parseWhatsApp('de R$ 900 mil por R$ 850 mil'), { preco: 'R$ 850.000', preco_antigo: 'R$ 900.000' });
});
test('text with nothing to read returns empty', () => {
  assert.deepEqual(parseWhatsApp('lindo imóvel, chama no zap'), {});
});

test('condomínio, IPTU and taxa prices are ignored', () => {
  assert.deepEqual(parseWhatsApp('R$ 850.000. Condomínio R$ 1.200, IPTU R$ 300'), { preco: 'R$ 850.000', condominio: 'R$ 1.200', iptu: 'R$ 300' });
  assert.equal(parseWhatsApp('Aluguel R$ 4.500 + taxa de condomínio de R$ 800').preco, 'R$ 4.500');
});

test('banheiros, condomínio and IPTU are read', () => {
  const r = parseWhatsApp('3 quartos, 4 banheiros. Valor R$ 850.000. Condomínio R$ 1.200, IPTU R$ 300/mês');
  assert.equal(r.banheiros, 4);
  assert.equal(r.condominio, 'R$ 1.200');
  assert.equal(r.iptu, 'R$ 300');
  assert.equal(r.preco, 'R$ 850.000');
  assert.equal(parseWhatsApp('2 wc, cond. R$ 650').banheiros, 2);
  assert.equal(parseWhatsApp('2 wc, cond. R$ 650').condominio, 'R$ 650');
});
