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
3. O servidor abre uma transação, **trava a linha da atividade** (`SELECT ... FOR UPDATE`), confere situação, prazo, forma de pagamento e vagas (confirmados + reservas vigentes), recusa uma segunda reserva aberta do mesmo CPF/CNPJ na mesma atividade e grava o pedido com o **preço do banco** e o contato informado. Valores enviados pelo navegador são ignorados. Cada endereço IP pode abrir no máximo 3 reservas por atividade em 24 h; tentativas recusadas não contam.
4. Fora da transação: cria (ou reutiliza) o cliente no Asaas e a cobrança com `externalReference` = pedido, e envia ao comprador o link privado do pedido por e-mail.
5. Pix: a página do pedido mostra QR Code, copia e cola e prazo, e consulta a situação a cada 10 s. Cartão e boleto: o cliente vai para a fatura do Asaas e volta pela `successUrl`.
6. O webhook (ou o cron, ou a abertura da página do pedido) confirma o pagamento consultando o Asaas. A página de sucesso nunca confirma nada sozinha.
7. Pedido confirmado: e-mail de confirmação e registro no painel. Se o envio falhar, a conciliação tenta de novo até 5 vezes em 7 dias. Cada e-mail espera no máximo alguns segundos pelo servidor de envio, e um mesmo endereço recebe até 5 links de pedido por dia.

Reserva: Pix e cartão, `holdMinutes` (padrão 60 min), com vencimento no dia em que a reserva termina; boleto, 2 dias de vencimento + `boletoHoldDays` (mínimo e padrão 5, cobrindo a compensação em dias úteis). Uma cobrança vencida (`OVERDUE`) não encerra o pedido enquanto a reserva vale. Boleto só é oferecido com antecedência suficiente da atividade.

## Falhas

| Situação                                          | Comportamento                                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Asaas recusa os dados                             | Pedido cancelado, vaga liberada, mensagem pedindo conferência dos dados                                                                    |
| Asaas não responde ao criar a cobrança            | Procura a cobrança pelo pedido; se encontrar, segue; se não puder saber, mantém o pedido e o cron decide (cancela se não existir cobrança) |
| Pagamento após a reserva expirar                  | Confirma se houver vaga; senão `conflict` com aviso no painel (reembolsar ou liberar vaga extra)                                           |
| Pagamento de atividade cancelada ou já iniciada   | `conflict` com aviso (reembolsar ou oferecer outra data)                                                                                   |
| Valor pago diferente do pedido                    | `conflict` com aviso                                                                                                                       |
| Reserva vencida e cliente abre a página do pedido | A página encerra a reserva na hora (mesma rotina do cron) e não mostra mais o Pix                                                          |
| Cobrança vencida (Pix/boleto)                     | Pedido expira e a vaga volta                                                                                                               |
| Chargeback                                        | Nota de revisão no pedido                                                                                                                  |

## Clube (assinatura mensal)

Formulário igual, sem parcelamento. Cria a assinatura `MONTHLY` com primeiro vencimento no dia; a primeira cobrança é exibida como no curso. Pagamento confirmado → assinatura ativa. Sem pagamento em 3 dias (boleto: depois do prazo de compensação, consultando o Asaas antes) → pedido expirado e assinatura removida no Asaas. Assinatura encerrada nunca volta a ficar ativa por um evento atrasado; mensalidade paga depois de a adesão expirar, ser cancelada ou reembolsada vira `conflict`; o reembolso total encerra a assinatura no Asaas; mensalidade em atraso de membro ativo gera aviso no pedido. A equipe pode encerrar a assinatura no painel; o evento `SUBSCRIPTION_DELETED`/`INACTIVATED` também encerra.

## Reembolso e cancelamento (painel)

- Cancelar pedido pendente: apaga as cobranças abertas no Asaas antes; se a cobrança acabou de ser paga, o cancelamento é recusado e o pedido é confirmado.
- Reembolso (papéis Administração e Financeiro): valor total ou parcial até o saldo, com motivo; registrado com a cobrança travada **antes** da chamada ao Asaas (clique duplo não estorna duas vezes). O pedido só vira `refunded` quando todas as cobranças dele (parcelas) estão estornadas. Um pedido de estorno sem resposta do Asaas bloqueia o valor por 15 min; depois, vale o total estornado que o Asaas informa.
