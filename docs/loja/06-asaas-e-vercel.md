# Loja: Asaas e Vercel

## Situação atual: pagamentos desligados

A loja só conhece o modo `request_only`: cada envio é uma solicitação sem cobrança. O código da loja não importa o cliente do Asaas, e `store_orders` não aceita situação de pagamento diferente de `not_started`. A chave do Asaas usada por cursos e Clube não tem efeito sobre a loja. A suíte ponta a ponta roda com a chave definida e confirma que a jornada inteira da loja faz zero chamadas ao gateway.

Não há variável de modo de cobrança: sem código de pagamento na loja, nenhum valor de ambiente poderia ligá-lo. `STORE_CHECKOUT_MODE` entra junto com a fase paga, com `request_only` como valor para ausência ou valor inválido. Os modos `sandbox` e `live` **não foram construídos**.

## Caminho para a fase paga (não iniciado)

Construir somente depois de concluídos: loja aberta com a conferência de maioridade pelo CPF, preços e estoque confirmados, tabela de frete, termos de compra aprovados e conta PJ aprovada pelo Asaas. Esboço do que falta:

1. Migração que libere `payment_status` e `shipment_status` além de `not_started`.
2. Uma nova tentativa de compra a partir de um orçamento aceito: revisão de preço, frete e estoque e autorização expressa do cliente. Um pedido antigo nunca é cobrado retroativamente.
3. Reserva atômica antes da cobrança, convertida ou liberada uma única vez pelos eventos.
4. Cobrança ou página hospedada pelo Asaas, com referência interna única e ID remoto registrado. Em timeout, consultar antes de tentar de novo.
5. Webhook autenticado, deduplicado por ID de evento e persistido antes da resposta, separando os eventos da loja dos de cursos e Clube, com conciliação periódica.
6. Sem número de cartão, CVV ou PIN na aplicação. A certificação PCI DSS do Asaas é do provedor, não da loja.

## Cadastro da conta PJ

Feito pelo representante legal, diretamente no portal oficial do Asaas. Documentos, dados pessoais e bancários **não** passam pelo projeto, chat, tickets ou arquivos. O que precisa ser confirmado com o Asaas antes da fase paga:

- aceitação do segmento (venda de bebidas alcoólicas);
- métodos habilitados (Pix, cartão, boleto), taxas e limites;
- se a loja usa a mesma conta de cursos e Clube ou uma conta separada. Se for separada, as credenciais e o roteamento de webhooks também precisam ser separados;
- quem responde pela conta e recebe os alertas.

Nada disso foi feito nesta etapa.

## Variáveis de ambiente da loja

Só nomes; os valores ficam na Vercel (variáveis sensíveis) ou no `.env` local, fora do repositório.

| Variável             | Valor em produção nesta fase                                | Efeito                            |
| -------------------- | ----------------------------------------------------------- | --------------------------------- |
| `STORE_OPEN`         | `true` depois dos Termos e do e-mail configurados           | Ausente ou `false`: loja fechada  |
| `STORE_ORDERS_EMAIL` | endereço da equipe, confirmado antes do primeiro envio real | Aviso de novo pedido (exige SMTP) |

O endereço previsto para os pedidos é o da Remedin (`joao@remedincachaca.com`). Confirme com o destinatário antes de configurar. O aviso não leva dados do cliente: só o protocolo, a modalidade, o subtotal ou as pendências e o link do painel.

### E-mail pela Cloudflare

O domínio está na Cloudflare, e o envio usa o **Email Sending** dela por SMTP autenticado: `SMTP_HOST=smtp.mx.cloudflare.net`, `SMTP_PORT=465` (TLS direto), `SMTP_USER=api_token` e `SMTP_PASSWORD` com um token de API que tenha a permissão "Email Sending: Edit". O remetente é `MAIL_FROM` (padrão `contato@esquinadacachacadf.com.br`).

No plano gratuito do Workers, a Cloudflare só entrega para **endereços de destino verificados** na conta. Por isso a loja não manda e-mail ao cliente: o cliente acompanha o pedido pelo protocolo e pelo link pessoal mostrado ao enviar. O destinatário de `STORE_ORDERS_EMAIL`, o de `CONTACT_EMAIL` (formulário de contato) e o e-mail de cada usuário do painel (recuperação de senha) precisam estar verificados em **Email Routing → Destination addresses**; confira com uma mensagem de teste pelo `/contato`.

O SMTP vale para o site inteiro. Cursos e Clube mandam ao comprador o link do pedido e as confirmações de pagamento (`08-INTEGRACAO-ASAAS.md`); no plano gratuito esses e-mails são recusados. Antes de ligar o Asaas, contrate o Workers Paid ou use outro serviço de envio.

Ao habilitar o domínio, a Cloudflare cria registros em `cf-bounce.<domínio>` e `cf-bounce._domainkey.<domínio>`, e cria `_dmarc` com `p=reject` se ainda não houver um. Confira antes se o domínio já tem DMARC. Se alguém responde como `contato@` por outro serviço (por exemplo, "Enviar como" no Gmail), troque para `p=none` antes, ou essas respostas passam a ser recusadas.

## Publicação

A loja foi publicada fechada na versão 1.2.0. A versão 1.3.0 troca a verificação por provedor pela conferência do CPF pela equipe. Ao mesclar na `main`, a Vercel publica e o build:

1. aplica as migrações pendentes no banco de produção (crie antes um ponto de restauração no Neon, ver `03-dados-e-estoque.md`). A `0002_store_age_by_cpf` exige que `store_orders` esteja vazia, como estava na 1.2.0 com a loja fechada;
2. roda o seed: cria a configuração `store`, liga a Remedin ao `slug` `cachaca-remedin` e importa o catálogo uma vez, sem preços.

Sem `STORE_OPEN=true`, `/loja` mostra só o aviso de loja ainda não aberta, e os links "Loja" não aparecem no menu, no rodapé nem em Parceiros. O painel da loja funciona mesmo assim: a equipe pode aprovar preços, contar o estoque e montar a tabela de frete antes da abertura.

O ambiente Preview da Vercel não tem banco nem segredos, de propósito. A prévia com a loja aberta é a Docker (`README.md`, seção Prévia, com `PREVIEW_STORE_OPEN=true`).

## Desligamento

Para fechar a loja: defina `STORE_OPEN=false` (ou remova a variável) na Vercel e publique de novo. Quem já tinha entrado deixa de ver as páginas na hora. Os pedidos continuam no painel.
