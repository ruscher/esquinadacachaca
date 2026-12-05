# Fluxos de pagamento

## Estados do pedido

| Estado      | Significado                                                       | Vaga                            |
| ----------- | ----------------------------------------------------------------- | ------------------------------- |
| `pending`   | Aguardando pagamento                                              | Reservada até `hold_expires_at` |
| `confirmed` | Pagamento confirmado pelo Asaas (ou assinatura ativa)             | Ocupada                         |
| `expired`   | Prazo de pagamento terminou                                       | Liberada                        |
| `cancelled` | Cancelado (equipe, falha ao criar cobrança, assinatura encerrada) | Liberada                        |
| `refunded`  | Estornado integralmente                                           | Liberada                        |
| `conflict`  | Pago depois do prazo, sem vaga disponível                         | Não ocupa; equipe decide        |

## Curso, evento ou experiência

1. A página da atividade mostra preço, vagas e formas de pagamento habilitadas (painel → Configurações → Pagamentos).
2. O formulário pede nome, e-mail, celular, CPF/CNPJ (validado com dígitos, inclusive CNPJ alfanumérico), forma de pagamento, parcelas (só cartão), aceite dos termos e declaração de maioridade.
3. O servidor abre uma transação, **trava a linha da atividade** (`SELECT ... FOR UPDATE`), confere situação, prazo, forma de pagamento e vagas (confirmados + reservas vigentes) e grava o pedido com o **preço do banco**. Valores enviados pelo navegador são ignorados.
4. Fora da transação: cria (ou reutiliza) o cliente no Asaas e a cobrança com `externalReference` = pedido.
5. Pix: a página do pedido mostra QR Code, copia e cola e prazo, e consulta a situação a cada 10 s. Cartão e boleto: o cliente vai para a fatura do Asaas e volta pela `successUrl`.
6. O webhook (ou o cron, ou a abertura da página do pedido) confirma o pagamento consultando o Asaas. A página de sucesso nunca confirma nada sozinha.
7. Pedido confirmado: e-mail de confirmação (se o SMTP estiver configurado) e registro no painel.

Reserva: Pix e cartão, `holdMinutes` (padrão 60 min); boleto, 2 dias de vencimento + `boletoHoldDays` (padrão 3). Boleto só é oferecido com antecedência suficiente da atividade.

## Falhas

| Situação                               | Comportamento                                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Asaas recusa os dados                  | Pedido cancelado, vaga liberada, mensagem pedindo conferência dos dados                                                                    |
| Asaas não responde ao criar a cobrança | Procura a cobrança pelo pedido; se encontrar, segue; se não puder saber, mantém o pedido e o cron decide (cancela se não existir cobrança) |
| Pagamento após a reserva expirar       | Confirma se houver vaga; senão `conflict` com aviso no painel (reembolsar ou liberar vaga extra)                                           |
| Cobrança vencida (Pix/boleto)          | Pedido expira e a vaga volta                                                                                                               |
| Chargeback                             | Nota de revisão no pedido                                                                                                                  |

## Clube (assinatura mensal)

Formulário igual, sem parcelamento. Cria a assinatura `MONTHLY` com primeiro vencimento no dia; a primeira cobrança é exibida como no curso. Pagamento confirmado → assinatura ativa. Sem pagamento em 3 dias → pedido expirado e assinatura removida no Asaas. A equipe pode encerrar a assinatura no painel; o evento `SUBSCRIPTION_DELETED`/`INACTIVATED` também encerra.

## Reembolso e cancelamento (painel)

- Cancelar pedido pendente: apaga as cobranças abertas no Asaas antes; se a cobrança acabou de ser paga, o cancelamento é recusado e o pedido é confirmado.
- Reembolso (papéis Administração e Financeiro): valor total ou parcial até o saldo, com motivo; enviado ao Asaas e registrado em `refunds`; o pedido muda quando o Asaas informa o estorno.
