# Deploy na Vercel

Adaptador oficial `@astrojs/vercel` (runtime Node.js 24), saída `server` com cache de CDN por rota.

## Primeira publicação

1. **Repositório:** importar o repositório na Vercel (framework Astro detectado; `vercel.json` já define instalação, build e região `gru1`, São Paulo). A versão do pnpm vem do campo `packageManager` do `package.json` pelo Corepack: definir `ENABLE_EXPERIMENTAL_COREPACK=1` nas variáveis do projeto.
2. **Banco PostgreSQL:** criar um banco gerenciado (por exemplo Neon pelo Marketplace da Vercel, região São Paulo). Usar a URL **com pooler** em `DATABASE_URL`.
3. **Armazenamento de fotos:** criar um Blob Store na Vercel e ligar ao projeto (gera `BLOB_READ_WRITE_TOKEN`).
4. **Variáveis de ambiente** (Production e Preview separadas): `ENABLE_EXPERIMENTAL_COREPACK=1`, `DATABASE_URL`, `SESSION_SECRET` (`openssl rand -base64 48`), `SITE_URL`, `ASAAS_API_KEY`, `ASAAS_ENVIRONMENT`, `ASAAS_WEBHOOK_TOKEN`, `CRON_SECRET`, `SMTP_*`, `MAIL_FROM`, `CONTACT_EMAIL`, `BLOB_READ_WRITE_TOKEN`. Nunca usar a chave de produção do Asaas no Preview.
5. **Build:** `vercel.json` roda `drizzle-kit migrate` e o conteúdo inicial (`database/seed.ts`, que só insere o que falta) antes do `astro build`. `SITE_URL` entra no build: depois de mudá-la, publicar de novo.
6. **Conteúdo inicial:** criado pelo build; nada a fazer.
7. **Primeiro administrador:** `pnpm admin:create email@dominio "Nome"` (mostra a senha provisória uma vez); no primeiro acesso o painel exige a troca dessa senha e o 2FA.
8. **Domínio:** ver `16-DNS-E-EMAIL.md`.
9. **Webhook do Asaas:** URL `https://<domínio>/api/asaas/webhook`, token igual a `ASAAS_WEBHOOK_TOKEN`.
10. **Cron:** `vercel.json` agenda `/api/cron/payments` uma vez por dia (09:00 UTC, 06:00 em Brasília), o limite do plano Hobby; no plano Pro, trocar para `*/15 * * * *`; a Vercel envia `Authorization: Bearer $CRON_SECRET`. No plano Hobby crons rodam no máximo uma vez por dia: com Hobby, as reservas ainda expiram corretamente (a contagem de vagas ignora reservas vencidas), mas a remoção das cobranças vencidas e o reprocessamento de eventos ficam diários. Recomendado: plano Pro.

## Ambientes

| Ambiente            | Banco                         | Asaas                    | Uso                   |
| ------------------- | ----------------------------- | ------------------------ | --------------------- |
| Desenvolvimento     | Docker local (`compose.yaml`) | gateway falso ou sandbox | `pnpm dev`            |
| Preview/Homologação | banco de homologação          | sandbox                  | cada branch publicada |
| Produção            | banco de produção             | produção                 | domínio oficial       |

## Operação

- Logs: Vercel → projeto → Logs (funções); erros de webhook também ficam no pedido (painel).
- Rollback: Vercel → Deployments → "Promote to Production" na versão anterior. Migrações são só aditivas; se uma migração precisar ser desfeita, restaurar o backup (`20-MANUTENCAO-E-BACKUP.md`).
- Proteção do painel: além do login com 2FA, é possível ativar "Vercel Authentication" só nos Previews.
