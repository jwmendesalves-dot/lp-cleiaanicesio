import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, uniqueSlug } from '../src/slug.js';

test('slugify strips accents, emoji and punctuation', () => {
  assert.equal(slugify('Casa Térrea no Belvedere II 🏡'), 'casa-terrea-no-belvedere-ii');
  assert.equal(slugify('  Sala — Wall Street!! '), 'sala-wall-street');
  assert.equal(slugify('Apê d\'Itália, 3ª torre'), 'ape-d-italia-3a-torre');
});
test('slugify of nothing usable falls back', () => {
  assert.equal(slugify('🏡🏡'), 'imovel');
});
test('uniqueSlug adds the first free suffix', () => {
  assert.equal(uniqueSlug('casa', new Set(['casa', 'casa-2'])), 'casa-3');
  assert.equal(uniqueSlug('casa', new Set()), 'casa');
});
