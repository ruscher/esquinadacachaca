# Loja: Asaas e Vercel

## Situação atual: pagamentos desligados

A loja só conhece o modo `request_only`: cada envio é uma solicitação sem cobrança. O código da loja não importa o cliente do Asaas, e `store_orders` não aceita situação de pagamento diferente de `not_started`. A chave do Asaas usada por cursos e Clube não tem efeito sobre a loja. A suíte ponta a ponta roda com a chave definida e confirma que a jornada inteira da loja faz zero chamadas ao gateway.

Não há variável de modo de cobrança: sem código de pagamento na loja, nenhum valor de ambiente poderia ligá-lo. `STORE_CHECKOUT_MODE` entra junto com a fase paga, com `request_only` como valor para ausência ou valor inválido. Os modos `sandbox` e `live` **não foram construídos**.

## Caminho para a fase paga (não iniciado)

Construir somente depois de concluídos: provedor de idade em produção, preços e estoque confirmados, tabela de frete, termos de compra aprovados e conta PJ aprovada pelo Asaas. Esboço do que falta:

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

| Variável                    | Valor em produção nesta fase                                | Efeito                            |
| --------------------------- | ----------------------------------------------------------- | --------------------------------- |
| `AGE_VERIFICATION_PROVIDER` | ausente até haver provedor contratado                       | Sem provedor a loja fica fechada  |
| `STORE_ORDERS_EMAIL`        | endereço da equipe, confirmado antes do primeiro envio real | Aviso de novo pedido (exige SMTP) |

O endereço previsto para os pedidos é o da Remedin (`joao@remedincachaca.com`). Confirme com o destinatário antes de configurar. O aviso não leva dados do cliente: só o protocolo, a modalidade, o subtotal ou as pendências e o link do painel.

## Publicação

A loja foi publicada na versão 1.2.0, fechada ao público. Ao mesclar na `main`, a Vercel publica e o build:

1. aplica a migração `0001_store` no banco de produção (crie antes um ponto de restauração no Neon, ver `03-dados-e-estoque.md`);
2. roda o seed: cria a configuração `store`, liga a Remedin ao `slug` `cachaca-remedin` e importa o catálogo uma vez, sem preços.

Sem `AGE_VERIFICATION_PROVIDER`, `/loja` mostra só o aviso de verificação indisponível, e os links "Loja" não aparecem no menu, no rodapé nem em Parceiros. O painel da loja funciona mesmo assim: a equipe pode aprovar preços, contar o estoque e montar a tabela de frete antes da abertura.

O ambiente Preview da Vercel não tem banco nem segredos, de propósito. A prévia com a loja aberta é a Docker (`README.md`, seção Prévia, com `PREVIEW_AGE_PROVIDER=simulator`).

## Desligamento

Para fechar a loja: remova `AGE_VERIFICATION_PROVIDER` e publique de novo. A loja fecha na hora, inclusive para quem já tinha verificado a idade, porque só conta a verificação do provedor configurado. Os pedidos continuam no painel.
