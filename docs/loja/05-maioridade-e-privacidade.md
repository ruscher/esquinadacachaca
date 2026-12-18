# Loja: maioridade e privacidade

## Verificação de idade

A maioridade é conferida pela equipe, pelo CPF, em três etapas:

1. **Entrada na loja.** Toda rota sob `/loja` passa pelo middleware (`src/middleware.ts`). Sem o cookie `loja_idade` (`HttpOnly`, 30 dias), a pessoa vai para `/loja/idade`, que avisa que a venda é só para maiores de 18 anos e que a idade será conferida. O botão "Tenho 18 anos ou mais, entrar" só abre as páginas. Ele não prova nada.
2. **Envio do pedido.** O formulário exige nome completo, CPF e data de nascimento. O servidor recusa um CPF com dígitos verificadores errados, uma data que não existe e quem ainda não fez 18 anos (aniversário em 29 de fevereiro conta a partir de 1º de março, art. 132 do Código Civil).
3. **Antes do orçamento.** O pedido chega como "a conferir". No painel, alguém da equipe consulta o CPF com a data de nascimento na consulta pública da Receita Federal, confere se o nome retornado é o do cliente e clica em "Maioridade conferida". O sistema registra quem conferiu e quando. Sem essa conferência, o painel não mostra o formulário de orçamento, `changeStatus` recusa o orçamento e o banco recusa um pedido orçado sem ela (restrição `store_orders_age_checked`). Se a conferência falhar, a equipe cancela o pedido.

Na retirada ou entrega, a equipe confere o documento com foto (ver Entrega e retirada).

Não guardamos documento, selfie ou biometria. O CPF e a data de nascimento servem só para essa conferência.

### Abrir e fechar a loja

| `STORE_OPEN`       | Comportamento                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| ausente ou `false` | Loja fechada: `/loja/idade` diz que a loja ainda não está aberta e oferece o Empório; links "Loja" somem do site |
| `true`             | Loja aberta, com a entrada e a conferência descritas acima                                                       |

## Entrega e retirada

O envio exige o aceite de que a retirada ou o recebimento será feito por maior de 18 anos com documento com foto. O manual de atendimento (`04-pedidos-e-frete.md`) orienta conferir o documento e não deixar garrafas desacompanhadas.

## Dados pessoais

| Dado                       | Onde                        | Por quê                                  | Retenção                             |
| -------------------------- | --------------------------- | ---------------------------------------- | ------------------------------------ |
| Nome, e-mail ou telefone   | `store_orders`              | Responder à solicitação                  | **a definir** (sem regra automática) |
| Endereço e CEP             | `store_orders` (só entrega) | Orçar e fazer a entrega                  | **a definir**                        |
| Observação do cliente      | `store_orders`              | Atendimento                              | **a definir**                        |
| Consentimento de novidades | `store_orders` (sim ou não) | Saber se pode enviar novidades           | junto com o pedido                   |
| CPF e data de nascimento   | `store_orders`              | Conferir a maioridade na Receita Federal | **a definir**                        |
| Carrinho                   | `store_carts`               | Lembrar os itens                         | apagado após 30 dias sem uso         |
| Quem conferiu e quando     | `store_orders`              | Provar a conferência                     | junto com o pedido                   |

O CPF aparece só na página do pedido no painel. Não vai no aviso por e-mail à equipe nem no CSV de pedidos, que também não leva dados de contato, e a auditoria registra ações e valores, nunca dados pessoais.

**Pendente com o jurídico:**

- validar este fluxo diante do ECA Digital (Lei 15.211/2025, art. 9º, que veda a autodeclaração) e do Decreto 12.880/2026: a entrada da loja é uma declaração, e a conferência real acontece antes do orçamento;
- prazo de guarda das solicitações, inclusive do CPF e da data de nascimento, e como atender pedidos de acesso e exclusão. Hoje a exclusão de um pedido é manual, no banco, e o CPF não pode ficar vazio num pedido guardado.

## Proteções da área

- Acompanhamento do pedido: o protocolo sozinho não abre nada. O link pessoal leva um token aleatório. O banco guarda só o hash dele. Na primeira visita o token sai da URL e vai para um cookie `HttpOnly` limitado ao caminho daquele pedido, também quando a visita passa antes pela página de entrada.
- `/loja` inteira: `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`, fora do sitemap e bloqueada no `robots.txt`. O cache de rotas do Astro fica desligado.
- Formulários: proteção de origem do Astro (CSRF); honeypot e limite de tentativas no envio do pedido; validação no servidor com Zod.
- Painel: 2FA, permissões `store` e `prices` verificadas no servidor em cada página, auditoria de cada ação.

## Textos legais

O link "condições da solicitação" aponta para `/termos`. O pedido guarda a versão (data de atualização da página) aceita. Antes de abrir a loja, o texto aprovado pelo advogado entra em **Páginas → Termos** no painel, com as condições próprias da solicitação: o que é e não é a solicitação, validade do orçamento, cancelamento, entrega só a adultos, uso do CPF para conferir a maioridade e identificação da vendedora com razão social e CNPJ.
