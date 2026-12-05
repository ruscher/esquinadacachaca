# Manutenção e backup

## Backup

- **Banco:** o provedor gerenciado (ex.: Neon) mantém restauração a um ponto no tempo; confirmar a janela do plano contratado. Backup lógico adicional semanal: `pg_dump --format=custom "$DATABASE_URL" > esquina-AAAA-MM-DD.dump`, guardado fora da Vercel, cifrado, por 90 dias (contém dados pessoais).
- **Fotos enviadas pelo painel:** Vercel Blob (replicado pelo serviço). Para cópia própria, baixar pelo painel da Vercel (Storage → Blob) ou pela API do Blob.
- **Código e fotos do site:** repositório Git (as fotos originais em alta ficam fora do repositório, em `docs/Fotos/` do diretório do projeto).

## Restauração

1. Criar um banco novo (ou ramo, no Neon) e restaurar: `pg_restore --clean --if-exists --no-owner -d "$NOVA_URL" esquina.dump`.
2. Apontar `DATABASE_URL` do ambiente para o banco restaurado e reimplantar.
3. Rodar o cron uma vez para reconciliar pagamentos ocorridos depois do backup (`/api/cron/payments`): o Asaas é a fonte da verdade.

## Rotina

| Frequência                       | Tarefa                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Diária                           | Painel inicial: alertas, pedidos pagos sem vaga, mensagens                                                   |
| Semanal                          | Backup lógico; conferir logs da função na Vercel                                                             |
| Mensal                           | `pnpm audit` e atualização de dependências (respeitando 7 dias de maturidade); aplicar retenção de mensagens |
| A cada mudança de foto do ensaio | `pnpm photos` e `pnpm db:seed`                                                                               |

## Atualizações

`pnpm outdated`, atualizar, `pnpm check && pnpm lint && pnpm test && pnpm test:e2e`, publicar em Preview, conferir, promover.

## Recuperação de falhas

- Webhook fora do ar: o Asaas guarda os eventos por 14 dias e pausa a fila após 15 falhas; reative em Asaas → Integrações → Webhooks e rode o cron.
- Pedido preso em "Aguardando": abra o pedido no painel e use "Atualizar com o Asaas".
