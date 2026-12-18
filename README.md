# Esquina da Cachaça

Site e painel da Esquina da Cachaça, Centro Cultural Etílico (Brasília/DF): Astro 7 renderizado no servidor, PostgreSQL, pagamentos pelo Asaas, hospedagem na Vercel. Versão 1.2.0 ([histórico](docs/21-CHANGELOG.md)). Documentação completa em [`docs/`](docs/).

## Rodar localmente

Requisitos: Node.js 26, pnpm, Docker (PostgreSQL), Python 3 com Pillow, Inkscape e Poppler só para regenerar marca e fotos.

```sh
pnpm install
docker compose up -d db              # PostgreSQL 18 em 127.0.0.1:54339
cp .env.example .env                 # preencha SESSION_SECRET (openssl rand -base64 48)
pnpm db:migrate
pnpm db:seed                         # conteúdo inicial (não sobrescreve edições)
pnpm admin:create voce@exemplo.com "Seu Nome"
pnpm dev                             # http://localhost:4321 (ou a próxima porta livre)
```

`drizzle-kit`, o seed e `db:photo-refresh` usam a `DATABASE_URL` do ambiente e, na falta dela, a do `.env` (a última, se houver mais de uma). Com a URL de produção no `.env`, esses comandos alteram produção: para trabalhar localmente, exporte a URL local antes (`export DATABASE_URL=postgres://esquina:esquina-dev@127.0.0.1:54339/esquina`).

Sem `ASAAS_API_KEY`, as páginas oferecem inscrição pelo WhatsApp; sem `SMTP_HOST`, nenhum e-mail é enviado; sem `BLOB_READ_WRITE_TOKEN`, uploads vão para `.data/uploads` (só em desenvolvimento).

### Prévia de produção em Docker

O build da Vercel servido por um container, com banco próprio (`esquina_site`), migrado e populado na subida. Usa o `.env` para os segredos.

```sh
docker compose --profile site up -d --build                     # http://localhost (porta 80)
WEB_PORT=8180 docker compose --profile site up -d --build       # outra porta, se a 80 estiver ocupada
docker compose --profile site run --rm site-migrate node database/create-admin.ts voce@exemplo.com "Seu Nome"
docker compose --profile site down                              # para tudo (os dados ficam no volume)
```

Sem `BLOB_READ_WRITE_TOKEN`, o envio de fotografias pelo painel fica desativado, como em produção.

A loja (`/loja`) fica fechada sem um provedor de verificação de idade. Para mostrá-la na prévia com o simulador, suba com `PREVIEW_AGE_PROVIDER=simulator docker compose --profile site up -d --build`; sem a variável ela volta a fechar. Detalhes da loja em [`docs/loja/`](docs/loja/).

Atrás de um proxy reverso com HTTPS (por exemplo Caddy com `reverse_proxy 127.0.0.1:8180`), grave no `.env` `WEB_PORT=8180` e `PREVIEW_SITE_URL=https://<seu-domínio>`: o Compose lê esses valores em toda subida, e os links do site (canônico, e-mails, retorno do Asaas) usam o domínio público. Valores com `$` (chaves do Asaas) vão entre aspas simples no `.env`.

## Comandos

| Comando                                | Uso                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev` / `pnpm build`              | Desenvolvimento / build da Vercel                                                                                  |
| `pnpm serve:build [porta]`             | Serve o build localmente como na Vercel                                                                            |
| `pnpm check` / `pnpm lint`             | TypeScript / Biome                                                                                                 |
| `pnpm test`                            | Unidade e integração (recria o banco `esquina_test`)                                                               |
| `pnpm test:e2e`                        | Build + Playwright (recria `esquina_e2e`, gateway Asaas falso)                                                     |
| `pnpm db:generate` / `pnpm db:migrate` | Migrações (Drizzle)                                                                                                |
| `pnpm db:photo-refresh`                | Aplica uma vez a troca de fotos da 1.1.0 em bancos antigos; `--preview` mostra, `--revert` desfaz                  |
| `pnpm photos`                          | Trata e exporta as fotos de `scripts/photos.json` (originais em `../docs/Fotos` e `../Fotos`, fora do repositório) |
| `pnpm brand`                           | Extrai logos e ícones dos PDFs da marca                                                                            |
| `pnpm catalog:check`                   | Compara o site da Remedin com `catalog/remedin.json`; `--photos DIR` baixa fotos novas                             |
| `pnpm catalog:import <arquivo>`        | Simula a importação do catálogo da loja e mostra o relatório; `--apply` grava                                      |

## Organização

| Caminho            | Conteúdo                                                                            |
| ------------------ | ----------------------------------------------------------------------------------- |
| `src/pages/`       | Rotas públicas, `admin/` (painel), `api/` (webhook Asaas, cron, formulários)        |
| `src/lib/`         | Regras: `auth`, `checkout`, `payment-sync`, `asaas`, `media`, `content`, `settings` |
| `src/db/schema.ts` | Esquema do banco                                                                    |
| `database/`        | Migrações, `seed.ts` e `content.ts` (conteúdo inicial), `create-admin.ts`           |
| `scripts/`         | Pipeline de fotos e marca, servidor do build, capturas, medição                     |
| `tests/`           | `unit/`, `integration/`, `e2e/`, `support/` (gateway Asaas falso, bancos de teste)  |
