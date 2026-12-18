# Loja: testes e entrega

Situação em 18/12/2026, versão 1.3.0. A maioridade é conferida pela equipe pelo CPF; a loja abre ao público com `STORE_OPEN=true`.

## Como reproduzir

```sh
docker compose up -d db                     # PostgreSQL local (as suítes recriam esquina_test e esquina_e2e)
pnpm lint && pnpm check                     # Biome e astro check
pnpm test                                   # unidade e integração
pnpm test:e2e                               # build + Playwright (loja aberta, Asaas falso)
pnpm exec playwright test tests/e2e/store.spec.ts   # só a loja, depois de um build
```

Prévia com a loja aberta: `PREVIEW_STORE_OPEN=true docker compose --profile site up -d --build` (ver README). Painel: crie um administrador com `create-admin` e entre em **Loja**.

## Resultados

| Verificação                                      | Resultado                                   |
| ------------------------------------------------ | ------------------------------------------- |
| `pnpm lint` (Biome)                              | sem erros                                   |
| `pnpm check` (astro check)                       | 0 erros, 0 avisos                           |
| `pnpm test`                                      | 147 de 147                                  |
| Playwright: chromium, celular (Pixel 7), firefox | 67 de 67                                    |
| Playwright: WebKit                               | não executado (falta `libicu74` no sistema) |
| axe WCAG 2.2 AA nas telas da loja                | sem violações (chromium e firefox)          |
| `pnpm audit`                                     | sem vulnerabilidades conhecidas             |

## O que os testes provam

| Cenário                                                                                                                                                           | Onde                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Pedido do carrinho ao painel sem Asaas e sem SMTP; protocolo consultável após recarregar; zero chamadas ao gateway com a chave do Asaas definida                  | `tests/e2e/store.spec.ts`    |
| Item com preço e item sem preço no mesmo pedido: subtotal conhecido, pendências, nenhum total                                                                     | e2e e `store-orders.test.ts` |
| Mudança de preço durante a revisão e revisão forjada: nova revisão                                                                                                | `store-orders.test.ts`       |
| Item retirado da venda não entra no pedido                                                                                                                        | `store-orders.test.ts`       |
| Mesmo envio repetido, inclusive em paralelo: um só pedido                                                                                                         | `store-orders.test.ts`       |
| Dois orçamentos disputando a última garrafa: uma reserva                                                                                                          | `store-orders.test.ts`       |
| Cancelamento em dobro e expiração: reserva devolvida uma vez                                                                                                      | `store-orders.test.ts`       |
| Orçamento vencido expira e não pode ser aceito                                                                                                                    | `store-orders.test.ts`       |
| Orçamento renovado depois da leitura da expiração não expira; interesse confirmado também vence e libera a reserva                                                | `store-orders.test.ts`       |
| Aprovação de preço recusada se o preço da loja ou o de referência mudou desde a prévia                                                                            | `store-orders.test.ts`       |
| Parceiro oculto: carrinho antigo não envia seus rótulos                                                                                                           | `store-orders.test.ts`       |
| Link pessoal aberto antes da entrada na loja: o token sai da URL e o pedido abre depois da entrada                                                                | e2e                          |
| Maioridade: menor de 18 (inclusive 29 de fevereiro), data impossível, CPF inválido recusados no envio; sem conferência da equipe não há orçamento, nem pelo banco | `store-orders.test.ts` e e2e |
| Protocolo sem o token pessoal não abre o pedido                                                                                                                   | `store-orders.test.ts` e e2e |
| Painel: aprovar preço, contar estoque, orçar com reserva, cancelar e liberar; todas as telas da loja carregam                                                     | e2e                          |
| Limpeza de carrinhos vencidos                                                                                                                                     | `store-orders.test.ts`       |
| Importação idempotente que preserva edições do painel                                                                                                             | `store-catalog.test.ts`      |

## Capturas

As telas foram capturadas em 360, 390, 768, 1366 e 1920 px, sem rolagem horizontal e sem erros de página. Uma seleção está em `capturas/`:

| Arquivo                | Tela                                   |
| ---------------------- | -------------------------------------- |
| `vitrine-celular.jpg`  | Vitrine, 390 px                        |
| `vitrine-desktop.jpg`  | Vitrine, 1366 px                       |
| `produto-celular.jpg`  | Ficha da Amburana, 390 px              |
| `carrinho-celular.jpg` | Carrinho com item sob consulta, 390 px |
| `revisao-celular.jpg`  | Revisão antes do envio, 390 px         |
| `recibo-celular.jpg`   | Recibo, 390 px                         |
| `painel-pedidos.jpg`   | Fila de pedidos no painel              |
| `painel-pedido.jpg`    | Detalhe do pedido com orçamento        |

## Desempenho (laboratório)

Build de produção servido localmente, Pixel 7 emulado, rede de 1,6 Mbit/s com 150 ms de latência, CPU 4x mais lenta. O cache já estava aquecido pela verificação de idade feita no mesmo contexto. Isso não substitui dados de campo.

| Página                           | TTFB   | LCP    | CLS | Transferido | JavaScript |
| -------------------------------- | ------ | ------ | --- | ----------- | ---------- |
| `/loja`                          | 151 ms | 244 ms | 0   | 121 KB      | 2 KB       |
| `/loja/produto/remedin-amburana` | 151 ms | 264 ms | 0   | 109 KB      | 2 KB       |
| `/loja/carrinho`                 | 151 ms | 240 ms | 0   | 175 KB      | 2 KB       |

A loja funciona sem JavaScript: filtros, volumes, carrinho e envio são links e formulários.

## Bloqueios reais

Para receber pedidos públicos (fase de solicitações):

1. Validação jurídica da conferência de maioridade e texto do advogado em **Páginas → Termos**, com razão social, CNPJ, uso do CPF e prazo de guarda das solicitações (`05`).
2. Email Sending da Cloudflare habilitado, variáveis SMTP e `STORE_ORDERS_EMAIL` na Vercel, destinatário verificado (`06`). Sem SMTP a loja funciona, mas ninguém é avisado de novos pedidos.
3. `STORE_OPEN=true` na Vercel e nova publicação.

Sem bloquear a abertura: contar o estoque no painel (saldo não contado vira "a confirmar"), tabela de frete (sem ela a entrega é orçada à mão), foto da Orgânica Jatobá e preço da Defumada 200 mL com a Remedin (`02`).

Para pagamentos reais, além dos itens acima: conta PJ aprovada pelo Asaas para o segmento e a construção do caminho de pagamento descrito em `06`, que não foi iniciada.
