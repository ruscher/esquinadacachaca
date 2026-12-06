# Deploy na Vercel

Adaptador oficial `@astrojs/vercel` (runtime Node.js 24), saída `server` com cache de CDN por rota.

## Primeira publicação

1. **Repositório:** enviar este projeto (`novo-site/`) para um repositório Git privado e importá-lo na Vercel (framework Astro detectado; `vercel.json` já define instalação, build e região `gru1`, São Paulo).
2. **Banco PostgreSQL:** criar um banco gerenciado (por exemplo Neon pelo Marketplace da Vercel, região São Paulo). Usar a URL **com pooler** em `DATABASE_URL`.
3. **Armazenamento de fotos:** criar um Blob Store na Vercel e ligar ao projeto (gera `BLOB_READ_WRITE_TOKEN`).
4. **Variáveis de ambiente** (Production e Preview separadas): `DATABASE_URL`, `SESSION_SECRET` (`openssl rand -base64 48`), `SITE_URL`, `ASAAS_API_KEY`, `ASAAS_ENVIRONMENT`, `ASAAS_WEBHOOK_TOKEN`, `CRON_SECRET`, `SMTP_*`, `MAIL_FROM`, `CONTACT_EMAIL`, `BLOB_READ_WRITE_TOKEN`. Nunca usar a chave de produção do Asaas no Preview.
5. **Build:** `vercel.json` roda `drizzle-kit migrate` antes do `astro build`, aplicando migrações pendentes ao banco do ambiente.
6. **Conteúdo inicial:** uma vez, com a `DATABASE_URL` do ambiente: `pnpm db:seed`.
7. **Primeiro administrador:** `pnpm admin:create email@dominio "Nome"` (mostra a senha provisória uma vez); no primeiro acesso o painel exige a troca dessa senha e o 2FA.
8. **Domínio:** ver `16-DNS-E-EMAIL.md`.
9. **Webhook do Asaas:** URL `https://<domínio>/api/asaas/webhook`, token igual a `ASAAS_WEBHOOK_TOKEN`.
10. **Cron:** `vercel.json` agenda `/api/cron/payments` a cada 15 min; a Vercel envia `Authorization: Bearer $CRON_SECRET`. No plano Hobby crons rodam no máximo uma vez por dia: com Hobby, as reservas ainda expiram corretamente (a contagem de vagas ignora reservas vencidas), mas a remoção das cobranças vencidas e o reprocessamento de eventos ficam diários. Recomendado: plano Pro.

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
