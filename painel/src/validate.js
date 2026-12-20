// Trust boundary: the panel's JSON becomes a file in the site repo, so only known keys pass.
export const TIPOS = ['Venda', 'Locação', 'Lançamento', 'Investimento'];
const STR = ['titulo', 'tipo', 'local', 'preco', 'extra', 'resumo', 'diferenciais', 'localizacao', 'video', 'preco_antigo', 'condominio', 'iptu'];
export const STATUS = ['disponivel', 'reservado', 'vendido'];
const NUM = ['area', 'quartos', 'suites', 'vagas', 'banheiros', 'ordem'];
const BOOL = { publicado: true, ja_tem_marca: false };
const ROTULO = { area: 'Área', quartos: 'Quartos', suites: 'Suítes', vagas: 'Vagas', banheiros: 'Banheiros', ordem: 'Posição' };

export function validateDados(d) {
  const erros = [];
  const dados = {};
  const fotos = Array.isArray(d.fotos) ? d.fotos.filter((f) => typeof f === 'string' && f) : [];
  if (!fotos.length) erros.push('Envie ao menos uma foto.');
  if (fotos.length > 20) erros.push('No máximo 20 fotos.');
  dados.fotos = fotos;
  for (const k of STR) {
    const v = d[k] == null ? '' : String(d[k]).trim();
    if (v) dados[k] = v;
  }
  if (!dados.titulo) erros.push('Escreva o nome do imóvel.');
  if (!dados.preco) erros.push('Escreva o valor (ou "Consulte").');
  if (!TIPOS.includes(dados.tipo)) erros.push('Escolha para que é o imóvel.');
  for (const k of NUM) {
    if (d[k] === '' || d[k] == null) continue;
    const n = typeof d[k] === 'number' ? d[k] : Number(String(d[k]).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) erros.push(`${ROTULO[k]}: use só número.`);
    else dados[k] = n;
  }
  for (const [k, def] of Object.entries(BOOL)) dados[k] = typeof d[k] === 'boolean' ? d[k] : def;
  dados.status = d.status || (d.vendido === true ? 'vendido' : 'disponivel'); // older files only have vendido
  if (!STATUS.includes(dados.status)) erros.push('Escolha a situação do imóvel.');
  if (/^CA-\d{3,}$/.test(d.codigo || '')) dados.codigo = d.codigo;
  return erros.length ? { ok: false, erros } : { ok: true, dados };
}
