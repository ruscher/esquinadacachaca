# Loja: dados e estoque

## Modelo

Migrações `database/migrations/0001_store.sql` e `0002_store_age_by_cpf.sql` (schema em `src/db/schema.ts`, seção Store). A única alteração em tabela existente é a coluna `partners.slug`, única e opcional.

| Tabela               | Conteúdo                                                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `store_products`     | Rótulo: parceiro, identificador externo, slug, texto, madeira, teor, foto, publicação, ordem                                 |
| `store_variants`     | SKU: volume, preço de referência do parceiro, preço da loja, à venda, estoque, reservado, mínimo, peso, medidas              |
| `stock_movements`    | Razão de cada mudança de estoque ou reserva, com motivo, pedido e autor                                                      |
| `store_carts`        | Carrinho guardado no servidor; o navegador só tem o cookie, e o banco guarda o hash dele                                     |
| `store_orders`       | Solicitação: protocolo, contato, CPF e nascimento, conferência de maioridade, recebimento, totais, orçamento, termos aceitos |
| `store_order_items`  | Cópia do que o cliente viu ao enviar; mudanças posteriores no catálogo não a alteram                                         |
| `store_order_events` | Histórico de situações, com a mensagem que o cliente vê e o autor                                                            |
| `shipping_rates`     | Tabela de entrega: faixa de CEP, peso máximo, preço, prazo, ativa, bloqueada                                                 |

## Regras guardadas pelo banco

- Preço da loja e de referência, quando presentes, são positivos; `null` significa desconhecido, nunca zero.
- Estoque `null` significa "nunca contado"; o reservado nunca passa do estoque nem fica negativo.
- Quantidade por item entre 1 e 24.
- Pedido com contato (e-mail ou telefone) e, na entrega, com CEP e endereço.
- Pedido orçado ou com interesse confirmado precisa da conferência de maioridade (`store_orders_age_checked`).
- `payment_status` e `shipment_status` só aceitam `not_started`. A fase paga vai precisar de uma migração própria para liberar outros valores.

## Concorrência

- **Envio do pedido:** cada tentativa tem uma chave única. Clique duplo, reenvio após falha de rede ou duas abas levam ao mesmo pedido.
- **Reserva:** só acontece quando a equipe envia um orçamento e marca "Reservar". Os SKUs são travados em ordem de id dentro da transação, e por isso dois orçamentos disputando a última garrafa não reservam os dois.
- **Liberação:** cancelar ou expirar devolve o que o razão diz que o pedido ainda segura. Uma segunda liberação não encontra nada a devolver.
- **Mudança de situação:** cada transição trava a linha do pedido, e por isso a equipe e a expiração automática nunca agem sobre o mesmo estado ao mesmo tempo.
- **Movimentos manuais:** contagem, entrada, perda e devolução travam o SKU, gravam o razão e o total na mesma transação, e são recusados se deixarem o estoque abaixo do reservado.

## Movimentos de estoque (painel)

| Movimento           | Efeito                                                                 |
| ------------------- | ---------------------------------------------------------------------- |
| Contagem            | Define o estoque apurado (o primeiro movimento de todo SKU)            |
| Entrada             | Soma garrafas recebidas                                                |
| Perda ou quebra     | Subtrai garrafas                                                       |
| Devolução conferida | Soma garrafas devolvidas; exige descrever a conferência antes de repor |
| Reserva / liberação | Automáticos, ligados ao orçamento do pedido                            |

Venda não existe nesta fase: nenhuma garrafa sai do estoque por pedido.

## Importação

Ver `02-catalogo-remedin.md`. A importação roda em uma transação: um erro desfaz tudo, e a simulação (padrão) também desfaz ao final.

## Reversão

As migrações não têm passo de desfazer automático (Drizzle não gera). Antes de aplicar uma delas em produção, crie um ponto de restauração do banco (branch do Neon).

Para reverter `0002_store_age_by_cpf` (versão 1.3.0), restaure o ponto de restauração criado antes dela e publique a versão 1.2.0. A 1.2.0 ainda lê as tabelas da loja, então removê-las não serve aqui.

Para desfazer a instalação da loja (`0001_store`, versão 1.2.0):

1. Restaurar o ponto de restauração, ou
2. Remover manualmente as tabelas da loja, os tipos `stock_reason`, `store_order_status` e `fulfillment`, a coluna `partners.slug` e a linha `0001_store` de `drizzle.__drizzle_migrations`, e publicar a versão anterior do site.

A opção 2 apaga pedidos e estoque. Exporte o CSV de pedidos antes.
