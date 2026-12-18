# Integração Asaas

Documentação consultada em 05/12/2026: https://docs.asaas.com (autenticação, clientes, cobranças, Pix, assinaturas, estornos, webhooks, idempotência).

## Configuração

| Variável              | Valor                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------- |
| `ASAAS_API_KEY`       | Chave da conta (sandbox começa com `$aact_hmlg_`, produção com `$aact_prod_`)               |
| `ASAAS_ENVIRONMENT`   | `sandbox` (`https://api-sandbox.asaas.com/v3`) ou `production` (`https://api.asaas.com/v3`) |
| `ASAAS_WEBHOOK_TOKEN` | Token do webhook (32 a 255 caracteres, sem espaços, diferente da chave da API)              |
| `ASAAS_BASE_URL`      | Somente testes: aponta o cliente para o gateway falso; recusado com `production`            |

Cabeçalhos enviados: `access_token`, `Content-Type: application/json`, `User-Agent: EsquinaDaCachaca/1.0` (obrigatório para contas criadas após 13/06/2024). Tempo limite de 15 s. Respostas 429/5xx e falhas de rede viram `AsaasUnavailable` (resultado incerto); 4xx vira `AsaasRejected` com as descrições do Asaas.

## Endpoints usados (`src/lib/asaas.ts`)

| Operação            | Endpoint                                                                                                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Criar cliente       | `POST /customers` (nome, CPF/CNPJ, e-mail, celular, `externalReference` = id interno, `notificationDisabled: true`)                                                                           |
| Criar cobrança      | `POST /payments` (`billingType` PIX, CREDIT_CARD ou BOLETO; `externalReference` = id do pedido; `callback.successUrl` = página do pedido; parcelamento com `installmentCount` + `totalValue`) |
| Consultar cobrança  | `GET /payments/{id}` (fonte da verdade a cada evento)                                                                                                                                         |
| Buscar por pedido   | `GET /payments?externalReference=` (após falha incerta)                                                                                                                                       |
| QR Code Pix         | `GET /payments/{id}/pixQrCode` (imagem e copia e cola)                                                                                                                                        |
| Remover cobrança    | `DELETE /payments/{id}` (reserva expirada ou pedido cancelado)                                                                                                                                |
| Estornar            | `POST /payments/{id}/refund` (total ou parcial, com motivo)                                                                                                                                   |
| Assinatura do Clube | `POST /subscriptions` (`cycle: MONTHLY`), `GET /subscriptions/{id}/payments`, `DELETE /subscriptions/{id}`                                                                                    |

Cartão é pago na fatura hospedada do Asaas (`invoiceUrl`): o site nunca recebe número, validade ou CVV.

As notificações do Asaas ao cliente ficam desligadas: o cadastro do cliente no Asaas é criado pelo primeiro comprador de um CPF e não pode ser reescrito por formulários seguintes (qualquer pessoa pode digitar um CPF). O site envia as mensagens para o contato informado em cada pedido. Por isso o SMTP é necessário antes de vender: sem ele o painel mostra o alerta, e o comprador só tem o link do pedido na tela em que pagou. O plano gratuito do Email Sending da Cloudflare só entrega a endereços verificados e não serve para isso (`loja/06-asaas-e-vercel.md`).

## Webhook

URL: `https://<domínio>/api/asaas/webhook`. Eventos a assinar no Asaas: todos de cobrança (`PAYMENT_*`) e de assinatura (`SUBSCRIPTION_*`). Tipo de envio: não sequencial (a ordem não importa, ver abaixo).

Processamento (`src/pages/api/asaas/webhook.ts`, `src/lib/payment-sync.ts`):

1. Compara `asaas-access-token` com `ASAAS_WEBHOOK_TOKEN` em tempo constante; diferente → 401.
2. Limita o corpo a 256 KB, valida o formato (id do evento, tipo, recurso) → 400 se inválido.
3. Grava o evento em `payment_events` com `asaas_event_id` único, sem o token do cartão; repetição → nada é refeito e a resposta é 200.
4. Consulta a cobrança no Asaas e aplica o estado atual ao pedido. Se o Asaas não responde, o evento fica pendente e o cron tenta de novo (até 12 vezes).

Como cada evento só dispara a leitura do estado atual da cobrança, eventos duplicados, atrasados ou fora de ordem levam ao mesmo resultado.

## Conciliação (cron)

`GET /api/cron/payments` com `Authorization: Bearer $CRON_SECRET`, agendado em `vercel.json` uma vez por dia, o limite do plano Hobby (no plano Pro, a cada 15 min: ver `15-DEPLOY-VERCEL.md`). Ele reprocessa eventos pendentes, expira reservas vencidas apagando a cobrança aberta (assim um Pix atrasado não chega depois), resolve pedidos cuja criação de cobrança teve resultado incerto e encerra adesões ao Clube sem o primeiro pagamento em 3 dias.

## Situação

Implementado e testado contra um gateway falso que segue os formatos da documentação (`tests/support/fake-asaas.ts`). **Não validado no sandbox real**: falta a chave de sandbox da conta da Esquina (ver pendências). Para homologar: criar conta em https://sandbox.asaas.com, gerar a chave, configurar o webhook e executar o roteiro de `10-TESTES-FINANCEIROS.md`.
