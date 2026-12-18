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

Login: e-mail e senha, sem prazo de validade. Senhas guardadas só como hash (PBKDF2) no secret `USERS`.

1. Rode `openssl rand -base64 48 | npx wrangler secret put SESSION_KEY --env producao`.
   Trocar esta chave desconecta todo mundo.
2. Rode `npx wrangler secret put GITHUB_TOKEN --env producao`.
   Use um token fine-grained, só deste repo, com Contents read/write e Actions read.
3. Rode `node scripts/usuarios.mjs email-da-cleia email-do-wadrian`.
   O script gera uma senha nova para cada e-mail, mostra só no terminal e grava os hashes no Cloudflare.
   Rodar de novo troca todas as senhas.
4. Rode `npx wrangler deploy --env producao`.
5. Teste: `curl https://<host>/api/imoveis` sem login tem que responder 401.

`DEV_SKIP_ACCESS=1` só existe em `.dev.vars` (desenvolvimento local). Nunca defina em produção.
Bloqueio: 5 senhas erradas seguidas para um e-mail cadastrado bloqueiam esse e-mail por 30 minutos (contador no KV `TENTATIVAS`).
Se o KV falhar, ninguém entra (503) até ele voltar.

## Limites

- Fotos: reduzidas no celular para no máximo 1600 px em JPEG, sem EXIF/GPS. Até 20 por imóvel.
- Vídeo: comprimido no celular para 720p (até 25 MB).
  - Se o aparelho não suportar, envia o MP4 original até 70 MB.
  - A fase 2 precisa da compressão no build para esse caso; até lá, um vídeo assim pode passar de 25 MB.
- Se `main` mudar durante o salvamento (faxina mensal), o painel tenta de novo uma vez e depois pede para tentar em instantes.
  O rascunho fica guardado no celular.
