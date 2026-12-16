# Painel da Cléia

Painel para celular onde a Cléia cadastra, edita, marca como vendido e exclui imóveis do site, sem conta no GitHub.
É um Cloudflare Worker: `public/` é a página e `src/` é a API. Cada "Salvar" vira **um commit** em
`data/imoveis/<slug>.json` (e nas fotos) no branch configurado. O GitHub Actions reconstrói o site.

Design: `../docs/superpowers/specs/2026-12-16-painel-cleia-design.md`.

## Rodar e testar

```bash
npm test              # node --test, sem dependências
cp .dev.vars.example .dev.vars   # coloque o GITHUB_TOKEN (você mesmo cria)
npx wrangler dev      # http://localhost:8787, BRANCH=painel-teste
```

Token: GitHub → Settings → Developer settings → Fine-grained tokens. Repositório só `lp-cleiaanicesio`.
Permissões: Contents read/write, Actions read. O token fica só no Worker; nunca vai para o navegador.

## Produção (só com "Sim, publica")

1. Cloudflare Zero Trust → Access → Applications → Self-hosted, para o host do painel.
   Login por One-time PIN e política "Emails" com o e-mail da Cléia e o do Wadrian.
   Anote o *team name* e o *Application Audience (AUD)*.
2. Em `wrangler.toml`, no bloco `[env.producao.vars]`, preencha `ACCESS_TEAM` e `ACCESS_AUD`.
   Esse bloco já aponta `BRANCH = "main"`. Quando o domínio existir, troque também `SITE_URL`.
3. Rode `npx wrangler secret put GITHUB_TOKEN --env producao`.
4. Rode `npx wrangler deploy --env producao`.
5. Teste: abra o painel em janela anônima. Tem que pedir o código por e-mail.
   `curl https://<host>/api/imoveis` sem login tem que responder 401.

`DEV_SKIP_ACCESS` só existe em `.dev.vars`. Nunca defina em produção.

## Limites

- Fotos: reduzidas no celular para no máximo 1600 px em JPEG, sem EXIF/GPS. Até 20 por imóvel.
- Vídeo: comprimido no celular para 720p (até 25 MB).
  - Se o aparelho não suportar, envia o MP4 original até 70 MB.
  - A fase 2 precisa da compressão no build para esse caso; até lá, um vídeo assim pode passar de 25 MB.
- Se `main` mudar durante o salvamento (faxina mensal), o painel tenta de novo uma vez e depois pede para tentar em instantes.
  O rascunho fica guardado no celular.
