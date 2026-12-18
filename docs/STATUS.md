# Status

Atualizado em 18/12/2026. Versão 1.2.0.

| Área                                                     | Situação                                                                     |
| -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Site público (17 páginas + notícias, atividades, pedido) | Pronto e testado                                                             |
| Painel administrativo (24 telas)                         | Pronto e testado                                                             |
| Pagamentos Asaas                                         | Pronto; testado contra gateway falso; **aguarda chave sandbox**              |
| E-mail                                                   | Código pronto; **aguarda caixa postal e SMTP**                               |
| Publicação                                               | No ar na Vercel (esquinadacachacadf.com.br) com banco Neon; prévia em Docker |
| Textos jurídicos                                         | Rascunhos **aguardando aprovação**                                           |
| Testes                                                   | Unidade, integração e ponta a ponta passando; WebKit pendente                |

## Renovação fotográfica (1.1.0)

| Etapa                                            | Situação                                    |
| ------------------------------------------------ | ------------------------------------------- |
| [Auditoria](fotografias/01-auditoria.md)         | Concluída                                   |
| [Curadoria](fotografias/02-curadoria.md)         | Concluída                                   |
| [Implementação](fotografias/03-implementacao.md) | Concluída                                   |
| [Validação](fotografias/04-validacao.md)         | Concluída; WebKit não testado neste sistema |

## Loja (`/loja`, publicada na 1.2.0, fechada ao público)

| Etapa                                                           | Situação                                                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Diagnóstico](loja/01-diagnostico.md)                           | Concluído                                                                  |
| [Catálogo Remedin](loja/02-catalogo-remedin.md)                 | 10 rótulos e 19 SKUs importados; preços da loja **aguardam aprovação**     |
| [Dados e estoque](loja/03-dados-e-estoque.md)                   | Pronto e testado; estoque **aguarda contagem**                             |
| [Pedidos e frete](loja/04-pedidos-e-frete.md)                   | Solicitações sem pagamento prontas; tabela de frete **vazia**              |
| [Maioridade e privacidade](loja/05-maioridade-e-privacidade.md) | Pronto com simulador; **aguarda provedor contratado** e texto jurídico     |
| [Asaas e Vercel](loja/06-asaas-e-vercel.md)                     | Pagamentos desligados; caminho de pagamento **não iniciado**               |
| [Testes e entrega](loja/07-testes-e-entrega.md)                 | Lint, check, 126 testes e 66 e2e passando; prévia Docker com a loja aberta |

Próximo passo: itens 1, 2 e 4 de `23-PENDENCIAS-E-VALIDACOES.md`. Loja: bloqueios em `loja/07-testes-e-entrega.md`.
