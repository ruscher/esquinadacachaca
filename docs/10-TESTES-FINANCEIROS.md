# Testes financeiros

## Executados (gateway falso, PostgreSQL 18 real)

`tests/integration/payments.test.ts` roda a lógica real contra `tests/support/fake-asaas.ts`, um servidor HTTP que imita os endpoints e formatos do Asaas, e um banco `esquina_test` recriado a cada execução. Resultado em 05/12/2026: **18 de 18 passaram**.

| Cenário pedido                                  | Teste                                                                                                                            | Resultado                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Pagamento Pix                                   | "a received payment confirms the order once…"                                                                                    | Passou                                                              |
| Cartão aprovado (fatura hospedada)              | "card checkout redirects to the hosted Asaas invoice"                                                                            | Passou                                                              |
| Cobrança pendente                               | Todos os fluxos começam pendentes e mostram a fatura                                                                             | Passou                                                              |
| Cobrança expirada                               | "an expired hold releases the seat and deletes the open charge"                                                                  | Passou                                                              |
| Cancelamento                                    | Pedido cancelado quando não há cobrança após falha                                                                               | Passou                                                              |
| Reembolso                                       | "a full refund marks the registration refunded" (inclui recusa acima do saldo e clique duplo: um único estorno chega ao gateway) | Passou                                                              |
| Reserva duplicada                               | "one buyer cannot hold two seats of the same activity"                                                                           | Passou                                                              |
| CPF reutilizado por terceiro                    | "a later form with the same CPF does not take over earlier orders"                                                               | Passou                                                              |
| Atividade cancelada após a reserva              | "payment for a cancelled activity is flagged, not confirmed"                                                                     | Passou                                                              |
| Vencimento antes do fim da reserva              | "an overdue charge inside its hold keeps the order pending"                                                                      | Passou                                                              |
| Eventos duplicados                              | mesmo teste do Pix: evento gravado uma vez, processado uma vez, token do cartão não gravado                                      | Passou                                                              |
| Eventos fora de ordem                           | "a stale event delivered after payment leaves the order confirmed"                                                               | Passou                                                              |
| Falha de comunicação / indisponibilidade        | "gateway outage keeps the order for reconciliation…" (503 seguidos)                                                              | Passou                                                              |
| Alteração de valores pelo cliente               | "price and description come from the database, not the form"                                                                     | Passou                                                              |
| Concorrência na última vaga                     | "the last seat goes to exactly one of concurrent buyers" (8 compras simultâneas, 1 vaga)                                         | Passou; **falha sem o `FOR UPDATE`** (verificado removendo a trava) |
| Pagamento após prazo sem vaga                   | "payment after the hold, with the seat taken, becomes a conflict"                                                                | Passou                                                              |
| Pagamento após prazo com vaga                   | "…with a seat free, confirms"                                                                                                    | Passou                                                              |
| Assinatura do Clube                             | "the Clube subscription confirms on its first payment" (e não volta a ativar depois de cancelada)                                | Passou                                                              |
| Webhook sem token, token errado, corpo inválido | "refuses missing or wrong tokens and malformed bodies"                                                                           | Passou                                                              |
| Webhook válido e reentrega                      | "accepts a valid event and answers 200 to its redelivery"                                                                        | Passou                                                              |

Ponta a ponta no navegador (`tests/e2e/checkout.spec.ts`, Chromium e Firefox): formulário do curso → página do pedido com Pix → pagamento simulado no gateway → webhook → página mostra "Inscrição confirmada". Passou.

## Não executados (dependem da conta Asaas)

- Cartão recusado e análise de risco: o cartão é digitado na fatura do Asaas; só o sandbox reproduz.
- Boleto real e compensação.
- Estorno de Pix real (prazo do banco).
- Entrega real do webhook pelo Asaas (fila, reenvio, logs).

## Roteiro de homologação no sandbox

1. Criar a conta sandbox, gerar a chave e definir `ASAAS_API_KEY`, `ASAAS_ENVIRONMENT=sandbox` na Vercel (ambiente Preview).
2. Cadastrar o webhook no Asaas: URL `/api/asaas/webhook` do Preview, token = `ASAAS_WEBHOOK_TOKEN`, eventos de cobrança e assinatura.
3. No painel, criar um curso com preço e 1 vaga; inscrever-se com Pix; pagar pelo sandbox (Asaas → cobrança → "Confirmar pagamento" ou "Pagar QR Code"); conferir pedido confirmado e e-mail.
4. Repetir com cartão de teste aprovado e com cartão recusado (números de teste da documentação do Asaas).
5. Estornar pelo painel e conferir `REFUNDED`.
6. Deixar uma reserva expirar (configurar 15 min) e rodar o cron manualmente: `curl -H "Authorization: Bearer $CRON_SECRET" https://<preview>/api/cron/payments`.
7. Assinar o Clube, pagar a primeira mensalidade, encerrar a assinatura no painel.
