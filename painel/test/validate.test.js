import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDados } from '../src/validate.js';

const base = { titulo: 'A', preco: 'Consulte', tipo: 'Venda', fotos: ['img/a.jpg'] };

test('missing titulo, preco and fotos give three errors', () => {
  assert.equal(validateDados({ titulo: '', preco: '', tipo: 'Venda', fotos: [] }).erros.length, 3);
});
test('numbers are coerced and empty numbers dropped', () => {
  const { dados } = validateDados({ ...base, quartos: '3', area: '', vagas: 2 });
  assert.equal(dados.quartos, 3);
  assert.equal('area' in dados, false);
  assert.equal(dados.vagas, 2);
});
test('non-numeric number is an error', () => {
  assert.equal(validateDados({ ...base, suites: 'duas' }).ok, false);
});
test('tipo outside the list is rejected', () => {
  assert.equal(validateDados({ ...base, tipo: 'Aluguel' }).ok, false);
});
test('unknown keys are dropped and booleans default', () => {
  const { dados } = validateDados({ ...base, hack: 1 });
  assert.equal('hack' in dados, false);
  assert.equal(dados.publicado, true);
  assert.equal(dados.vendido, false);
});
test('more than 20 photos is rejected', () => {
  assert.equal(validateDados({ ...base, fotos: Array(21).fill('img/a.jpg') }).ok, false);
});
test('strings are trimmed', () => {
  assert.equal(validateDados({ ...base, titulo: '  Casa  ' }).dados.titulo, 'Casa');
});
