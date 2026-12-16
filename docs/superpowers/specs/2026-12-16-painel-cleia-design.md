# Painel da Cléia: design

Data: 2026-12-16. Repo: `jwmendesalves-dot/lp-cleiaanicesio`.

## Intenção

A corretora Cléia Anicésio passa a cadastrar, editar, marcar como vendido e excluir os
imóveis do próprio site, pelo celular, sem conta no GitHub e sem depender do Wadrian.
Hoje cada imóvel passa pelo Wadrian, e o Pages CMS exige conta GitHub, que ela não tem.
O objetivo é descentralizar: ela opera sozinha e o Wadrian só entra se algo quebrar.

Junto vem a migração já pendente do site, do GitHub Pages para o Cloudflare Pages, com
domínio próprio (ainda não registrado).

## Metas

- Painel web para celular: listar, buscar, criar, editar, marcar vendido, despublicar e excluir.
- Editar todos os campos do imóvel, inclusive fotos (escolher a capa e a ordem) e vídeo.
- Vídeo comprimido sozinho, sem ela pensar em tamanho.
- Botão "Colar texto do WhatsApp" que preenche valor, m², quartos, suítes e vagas por regex.
- Prévia ao vivo do card como ele aparece no site.
- Site no Cloudflare Pages, build com cache de imagens, pronto para domínio próprio.
- Custo zero recorrente, fora o domínio.

## Não-metas

- Banco de dados. O repo é a fonte da verdade, com um JSON por imóvel.
- Aprovação do Wadrian antes de publicar. Ela publica direto.
- Paginação da vitrine. Fica para quando houver mais de 40 imóveis.
- Leads, área do cliente, vários corretores.
- IA paga para ler o texto do WhatsApp.

## Anti-metas (falha mesmo funcionando)

- A Cléia perder o que digitou por um erro de rede ou conflito.
- Foto publicada com GPS no EXIF, ou foto original sem marca d'água exposta no site.
- Token do GitHub chegar ao navegador.
- Qualquer pessoa além dela e do Wadrian conseguir salvar.
- Publicação em produção (push em `main`, deploy do site, DNS) sem o "Sim, publica" do Wadrian.

## Restrições

- Plano grátis do Cloudflare: 25 MiB por arquivo em Pages, 20.000 arquivos por deploy,
  100 MB por requisição no Worker.
- O build atual (`build.py`, Python e Pillow) gera webp com marca d'água em `img/_web/`
  e precisa continuar sendo o único gerador do site.
- `faxina.yml` recria `main` todo dia 1 com force-push. Um commit do painel nessa janela falha.
- Formato dos JSON é o do `.pages.yml` atual. Os arquivos existentes continuam válidos.
- Escala alvo: 200 imóveis, cerca de 10 fotos cada.

## Abordagens consideradas

1. **Página estática e Worker no Cloudflare, que commitam no GitHub (escolhida).** O repo segue
   como fonte, então build, histórico e "desfazer" continuam funcionando. Custo zero e poucas peças.
2. **CMS git pronto (Sveltia, Decap).** Descartado: exige conta GitHub de quem edita ou
   serviço da Netlify. É o mesmo bloqueio do Pages CMS.
3. **Vercel e Supabase.** Descartado. O plano grátis da Vercel proíbe uso comercial (o Pro custa
   US$ 20 por mês). O Supabase grátis pausa depois de 7 dias sem uso e limita a 5 GB de tráfego. E o site
   teria de ser reescrito para ler de um banco.

Vídeo:

- **Escolhido (decisão do Claude, sem objeção do Wadrian):** comprimir no celular com
  WebCodecs, pela lib Mediabunny, para 720p. Reserva: aceitar o original até 100 MB e o build
  comprime com `ffmpeg`.
- **Rejeitado:** só o build comprimir. O limite cai para 100 MB, o upload fica lento no 4G e
  o repo incha.

## Decisões tomadas na conversa

- Cadastrar, editar, marcar vendido e excluir. Sem banco.
- Sem aprovação: a Cléia publica direto.
- Vendido (decisão do Claude): o imóvel continua na vitrine com selo "Vendido", sem preço
  e sem botão de WhatsApp ou de "enviar a um cliente". Vai para o fim da ordenação.
- Cache de `img/_web` no build.
- Migração para o Cloudflare Pages, com domínio próprio a registrar.
- Ficar no Cloudflare, não em Vercel com Supabase.

## Arquitetura

```
celular da Cléia ──Access (código por e-mail)──> Worker "cleia-painel"
                                                ├─ assets: painel (HTML/JS/CSS)
                                                └─ /api/* ──token fine-grained──> GitHub API
                                                                                    │ commit em main
                                                          GitHub Actions (site.yml) <┘
                                                          build.py + cache ──wrangler──> Cloudflare Pages (site)
```

### Hospedagem e acesso

- O painel é um Worker com Static Assets, projeto `cleia-painel`, separado do site.
  Deploy do site não redeploya o painel, e o contrário também vale.
- O host é `painel.<dominio>`. Até o domínio existir, usa `cleia-painel.<conta>.workers.dev`.
- O login é Cloudflare Access com One-time PIN por e-mail, numa aplicação que cobre o host inteiro.
  A allowlist tem os e-mails da Cléia e do Wadrian. Os e-mails ainda não foram informados.
- O Worker valida o header `Cf-Access-Jwt-Assertion` em todo `/api/*`, conferindo assinatura
  pelo JWKS da equipe, `aud` e expiração. Sem JWT válido, responde 401.
  Isso protege o painel mesmo se alguém achar a URL `workers.dev`.
  O desenvolvimento local liga `DEV_SKIP_ACCESS=1` em `.dev.vars`, e isso nunca vai para produção.
- Secrets do Worker: `GITHUB_TOKEN`, um fine-grained só para este repo com Contents
  read/write e Actions read. Vars: `REPO`, `BRANCH` (que é `main` em produção, branch de teste no dev),
  `SITE_URL`, `ACCESS_TEAM`, `ACCESS_AUD`.

### API do Worker

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/imoveis` | Lista todos os imóveis. Lê a árvore de `data/imoveis` e devolve os JSON com o `sha` de cada um. |
| GET | `/api/imoveis/:slug` | Devolve um JSON e o seu `sha`. |
| POST | `/api/blob` | Repassa em stream um blob de mídia ao GitHub e devolve o `sha`. |
| PUT | `/api/imoveis/:slug` | Cria ou atualiza. Corpo JSON com `dados`, `sha_base` (vazio quando cria) e as mídias novas como `{sha, tipo: foto|video}`. |
| DELETE | `/api/imoveis/:slug?sha=` | Exclui o JSON e as mídias que só ele usa. |
| GET | `/api/status` | Status do último run de `site.yml`, para o aviso "publicando". |
| GET | `/api/midia/*` | Proxy das mídias do repo para mostrar no painel (raw do GitHub com o token). |

Upload de mídia (decisão do Claude, por causa dos 10 ms de CPU e 128 MB do Worker grátis):
o celular converte cada mídia para o corpo que a API de blobs espera
(`{"content":"<base64>","encoding":"base64"}`) e manda para `POST /api/blob`, uma requisição por
arquivo. O Worker confere JWT e `Content-Length` e repassa o corpo em stream para
`POST /repos/:repo/git/blobs` sem ler nem decodificar, então quase não gasta CPU nem memória.
Devolve o `sha`. O `PUT` do imóvel depois recebe só JSON com os `sha` dos blobs.
Blob enviado e não usado em árvore é inofensivo e some na faxina.
O limite de 100 MB por requisição, com o aumento de 33% do base64, põe o teto do vídeo de reserva
em **70 MB** brutos. Validar no spike antes de construir o resto: um blob de 25 MB e um de 70 MB
pelo Worker grátis, sem estourar CPU.

Salvar é sempre **um commit** pela Git Data API:

1. Lê `refs/heads/BRANCH`, depois o commit e a sua árvore.
2. Confere o `sha` atual de `data/imoveis/<slug>.json` contra `sha_base`. Se for diferente, responde 409
   com "alguém mudou este imóvel; recarregue". Na criação, se o arquivo já existir, também é 409.
3. Cria o blob do JSON. As mídias já chegaram como blobs pelo `/api/blob`.
4. Cria a árvore sobre a árvore base, removendo com `sha: null` as mídias que saíram do imóvel e
   que nenhum outro JSON referencia.
5. Cria o commit `Painel: <ação> <titulo>`, com autor fixo "Painel Cléia".
6. Atualiza o ref sem force. Se der 422 porque o ref andou, refaz do passo 1 uma vez.
   Se falhar de novo, responde 503 com "tente de novo em instantes". É o caso da faxina.

O corpo é validado no Worker com tipos e tamanhos:

- `titulo` e `preco` obrigatórios; `tipo` dentro da lista; números como número.
- Ao menos 1 foto. No máximo 20 fotos e 1 vídeo.
- Imagem `image/jpeg` ou `image/webp` até 3 MB depois do redimensionamento.
- Vídeo `video/mp4` até 25 MB. Ou até 70 MB se veio pelo caminho de reserva.

Os caminhos de mídia são gerados no Worker, nunca vindos do cliente:
`img/<slug>-<6 hex>.jpg|webp` e `vid/<slug>-<6 hex>.mp4`.

### Slug

- Gerado do `titulo` na criação: minúsculas, sem acento, só `a-z0-9-`. Se o nome já existir,
  recebe sufixo `-2`, `-3` e assim por diante.
- **Não muda** quando o título é editado, porque a URL do imóvel já pode ter circulado no WhatsApp.

### Modelo do JSON

São os campos do `.pages.yml`, mais `vendido`:

`fotos[]`, `titulo`, `tipo` (Venda, Locação, Lançamento ou Investimento), `local`, `preco`, `area`,
`quartos`, `suites`, `vagas`, `extra`, `resumo`, `diferenciais` (uma informação por linha),
`localizacao`, `ja_tem_marca`, `video`, `preco_antigo`, `publicado`, `ordem` e **`vendido`** (booleano).

Campo vazio é gravado como ausente ou `""`, como o Pages CMS já fazia. O `build.py` tolera os dois.

### Painel (cliente)

- HTML, CSS e JS sem framework, mobile-first. Uma página com duas vistas:
  - **Lista:** busca por texto e filtro por tipo e estado (publicado, rascunho, vendido).
  - **Formulário:** criar ou editar o imóvel.
- **Fotos:** escolher várias da galeria ou da câmera. Reordenar arrastando, com botões ↑ ↓
  para acessibilidade. A 1ª é a capa, marcada com o selo "Capa", e há o botão "Tornar capa".
  Remover foto.
  - Antes de enviar, cada foto passa por `createImageBitmap(file, {imageOrientation:'from-image'})`,
    vai para um canvas de no máximo 1600 px e sai como JPEG com qualidade 0,85.
    O canvas descarta o EXIF, então o GPS some.
- **Vídeo:** Mediabunny converte para H.264 720p, com cerca de 2,5 Mbps e AAC.
  Mostra barra de progresso e não deixa salvar até terminar.
  - Sem suporte a WebCodecs, ou se a conversão falhar: aceita o original até 70 MB e avisa
    "o site vai comprimir, pode demorar mais para aparecer". Acima disso, pede um vídeo mais curto.
- **Colar texto do WhatsApp:** abre uma caixa de texto, passa o parser por regex e preenche só os
  campos achados. Os campos preenchidos ficam destacados para ela conferir. Não sobrescreve
  sem mostrar o que mudou.
  - O parser fica em um módulo puro (`painel/parse.js`) com testes sobre os padrões:
    - Valor: `R$ 980.000`, `980 mil`, `R$ 1,2 milhão`, `980k`.
    - Área: `160 m²`, `160m2`, `160 metros`.
    - `3 quartos`, `3 qts`, `3 dormitórios`.
    - `2 suítes`, `2 suites`.
    - `2 vagas`, `2 garagens`.
- **Prévia ao vivo:** o card usa a mesma marcação de `card()` e `label()` do `build.py`
  (`.prop`, `.lab-kind`, `.lab-title`, `.lab-meas`, `.lab-price`) e carrega `site.css` do
  `SITE_URL`, para não divergir do site. As fontes Newsreader e Geist vêm do mesmo link do site.
  - A linha de medidas replica `medidas()`: área, quartos, suítes e vagas no singular ou plural, mais o extra, com no máximo 3 itens no card.
- **Ações:**
  - Salvar.
  - Mostrar ou esconder no site (`publicado`).
  - Marcar vendido ou desmarcar.
  - Excluir. Abre confirmação com o título digitado ou um "Excluir de vez" em destaque.
  - Posição na vitrine (`ordem`).
- **Depois de salvar:** mostra "Salvo. O site atualiza em cerca de 1 a 2 minutos" e consulta
  `/api/status` até o run terminar.
- **Rascunho local:** o formulário é guardado em `localStorage` a cada mudança. Se o salvamento
  falhar por rede, 409 ou 503, nada se perde. No 409, mostra a versão nova e mantém o texto dela.
  As fotos ainda não enviadas ficam em IndexedDB.
- Tudo em português. Botões com no mínimo 44 px. Labels reais nos inputs. Foco visível.

### Mudanças no site (`build.py`, workflows)

1. **Vendido.** Com `vendido: true`:
   - O card ganha o selo "Vendido", não mostra o preço e esconde os botões de WhatsApp e de
     "Enviar a um cliente".
   - A página do imóvel mostra "Vendido" no lugar do preço e esconde o CTA.
   - A ordenação manda os vendidos para o fim.
2. **Cache.** `actions/cache` para `img/_web` (e `vid/_web`), com chave pelo run e `restore-keys`
   pelo prefixo. O `web_image` já reaproveita o arquivo existente.
3. **Publicar só o necessário.** O `_site` leva `img/_web`, `og`, os vídeos publicados e os assets do site
   (como `img/cleia_hero.webp` e a marca). Nunca leva as fotos originais sem marca.
   A lista exata fica com o builder, a partir das referências do HTML gerado.
4. **Vídeo de reserva.** Se um vídeo passa de 20 MB, o build comprime com `ffmpeg` para
   `vid/_web/` (720p, cerca de 2,5 Mbps), com cache, e o HTML aponta para a versão comprimida.
   Antes do deploy, uma checagem falha o build se algum arquivo do `_site` passar de 25 MiB.
5. **Deploy (decisão do Claude).** Até o domínio existir, o site oficial continua sendo o GitHub
   Pages, e `BASE` e `SITE_URL` seguem `https://jwmendesalves-dot.github.io/lp-cleiaanicesio/`. O
   `site.yml` ganha um job extra que também publica o mesmo `_site` no Cloudflare Pages
   (`cloudflare/wrangler-action`, `pages deploy _site --project-name=<projeto>`), só como teste.
   Quando o domínio existir, `BASE` passa a ser o domínio, o job do GitHub Pages vira o
   redirecionamento do item 6 e o Cloudflare vira o oficial. Isso é uma troca só, com "Sim, publica".
   Os secrets `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` ficam no repo.
   O `BASE` vem de uma variável do repo.
6. **Redirecionamento.** Quando o domínio existir, o GitHub Pages passa a publicar só uma página que
   redireciona cada URL antiga, `/lp-cleiaanicesio/<caminho>`, para o mesmo caminho no domínio novo.
   Antes disso o GitHub Pages segue como está.
7. **`.pages.yml`.** Ganha o campo `vendido` e fica como painel reserva do Wadrian.

## Ordem (decisão do Wadrian)

- **Fase 1, agora:** painel e Worker, testes, e o `vendido` no `build.py` (item 1 das mudanças no site).
- **Fase 2, depois:** cache, publicar só o necessário, vídeo de reserva no build, deploy no Cloudflare,
  domínio, redirecionamento e a decisão de tornar o repo privado. O repo hoje é público, então as
  fotos originais sem marca podem ser baixadas pelo GitHub. Isso continua até a fase 2.

## Testes e "pronto"

- O parser do WhatsApp e o slug têm testes unitários (`node --test`).
- A lógica de commit do Worker é testada contra um GitHub falso: 409 por `sha` diferente,
  nova tentativa no 422, remoção de mídia órfã e mídia compartilhada não removida.
- O `build.py` tem um teste para o `vendido`: card sem preço, com selo e no fim da vitrine.
- **Pronto quando:** o painel roda local (`wrangler dev`) contra uma **branch de teste** do repo,
  e criar, editar, trocar a capa, enviar vídeo, marcar vendido e excluir aparecem como commits nessa
  branch. O `build.py` rodado nessa branch gera o site certo.
  - Deploy real do painel, Access, push em `main`, migração do site e DNS só com "Sim, publica".

## Pendências que dependem do Wadrian

- Os e-mails da Cléia e do Wadrian para o Access.
- Criar o token fine-grained do GitHub e colocá-lo em `.dev.vars` ou como secret. Claude não digita tokens.
- Conta Cloudflare (Access, Worker, Pages) e o token da API para o Actions.
- O domínio, quando for registrado.

## Fica com o builder

- Estrutura de arquivos do painel e do Worker. Sugestão: `painel/` no mesmo repo, com o próprio
  `wrangler.toml` e fora do `_site`.
- O desenho visual do painel, coerente com o site: Newsreader, Geist e a paleta do `site.css`.
- A forma de mostrar a reordenação e o progresso.
