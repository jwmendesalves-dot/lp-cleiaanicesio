export function slugify(titulo) {
  const s = String(titulo || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ª/g, 'a').replace(/º/g, 'o')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'imovel';
}

export function uniqueSlug(base, existing) {
  if (!existing.has(base)) return base;
  let n = 2;
  while (existing.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
