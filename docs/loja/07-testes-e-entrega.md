# Loja: testes e entrega

Situação em 18/12/2026, versão 1.2.0. O código está em produção com a loja fechada ao público: sem provedor de verificação de idade, `/loja` não abre.

## Como reproduzir

```sh
docker compose up -d db                     # PostgreSQL local (as suítes recriam esquina_test e esquina_e2e)
pnpm lint && pnpm check                     # Biome e astro check
pnpm test                                   # unidade e integração
pnpm test:e2e                               # build + Playwright (loja aberta pelo simulador, Asaas falso)
pnpm exec playwright test tests/e2e/store.spec.ts   # só a loja, depois de um build
```

Prévia com a loja aberta: `PREVIEW_AGE_PROVIDER=simulator docker compose --profile site up -d --build` (ver README). Painel: crie um administrador com `create-admin` e entre em **Loja**.

## Resultados

| Verificação                                      | Resultado                                   |
| ------------------------------------------------ | ------------------------------------------- |
| `pnpm lint` (Biome)                              | sem erros                                   |
| `pnpm check` (astro check)                       | 0 erros, 0 avisos                           |
| `pnpm test`                                      | 126 de 126                                  |
| Playwright: chromium, celular (Pixel 7), firefox | 66 de 66                                    |
| Playwright: WebKit                               | não executado (falta `libicu74` no sistema) |
| axe WCAG 2.2 AA nas telas da loja                | sem violações (chromium e firefox)          |
| `pnpm audit`                                     | sem vulnerabilidades conhecidas             |

## O que os testes provam

| Cenário                                                                                                                                          | Onde                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| Pedido do carrinho ao painel sem Asaas e sem SMTP; protocolo consultável após recarregar; zero chamadas ao gateway com a chave do Asaas definida | `tests/e2e/store.spec.ts`    |
| Item com preço e item sem preço no mesmo pedido: subtotal conhecido, pendências, nenhum total                                                    | e2e e `store-orders.test.ts` |
| Mudança de preço durante a revisão e revisão forjada: nova revisão                                                                               | `store-orders.test.ts`       |
| Item retirado da venda não entra no pedido                                                                                                       | `store-orders.test.ts`       |
| Mesmo envio repetido, inclusive em paralelo: um só pedido                                                                                        | `store-orders.test.ts`       |
| Dois orçamentos disputando a última garrafa: uma reserva                                                                                         | `store-orders.test.ts`       |
| Cancelamento em dobro e expiração: reserva devolvida uma vez                                                                                     | `store-orders.test.ts`       |
| Orçamento vencido expira e não pode ser aceito                                                                                                   | `store-orders.test.ts`       |
| Orçamento renovado depois da leitura da expiração não expira; interesse confirmado também vence e libera a reserva                               | `store-orders.test.ts`       |
| Aprovação de preço recusada se o preço da loja ou o de referência mudou desde a prévia                                                           | `store-orders.test.ts`       |
| Parceiro oculto: carrinho antigo não envia seus rótulos; aviso de reposição recusado enquanto o rótulo aparece indisponível                      | `store-orders.test.ts`       |
| Link pessoal aberto antes da verificação de idade: o token sai da URL e o pedido abre depois da verificação                                      | e2e                          |
| Maioridade: ausente, forjada, de outro site, de outro estado, vencida, reutilizada, menor de idade                                               | `store-orders.test.ts` e e2e |
| Protocolo sem o token pessoal não abre o pedido                                                                                                  | `store-orders.test.ts` e e2e |
| Painel: aprovar preço, contar estoque, orçar com reserva, cancelar e liberar; todas as telas da loja carregam                                    | e2e                          |
| Limpeza de carrinhos e verificações vencidas                                                                                                     | `store-orders.test.ts`       |
| Importação idempotente que preserva edições do painel                                                                                            | `store-catalog.test.ts`      |

Os testes de reserva concorrente e de acesso pelo token foram conferidos ao contrário: sem o travamento das linhas e sem a checagem do token, os dois falham.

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

## Falhas encontradas e corrigidas

- Protocolo com 11 caracteres (o acompanhamento dava 404): agora tem sempre 8 caracteres de um alfabeto sem ambiguidades.
- Contraste da nota "Selecionado" no volume escolhido (4,4:1): passou para o verde-escuro.
- No celular, os botões do carrinho se sobrepunham e o botão fixo de adicionar cobria o próprio formulário.
- Carrinhos abandonados e verificações vencidas nunca eram apagados.
- A expiração automática podia vencer um orçamento renovado no mesmo instante; um interesse confirmado segurava a reserva para sempre.
- O link pessoal aberto sem verificação de idade levava o token para a URL da verificação.
- Os links dos e-mails usavam o endereço do pedido HTTP em vez do endereço configurado do site.
- Avisos de reposição podiam sair para um rótulo ainda indisponível, e a linha do inscrito ficava guardada depois do aviso.
- A aprovação de preços não percebia um preço da loja alterado por outra pessoa durante a prévia.
- Valores em reais sem teto podiam estourar o inteiro do banco.
- Travas de SKU no modo `FOR UPDATE` conflitavam com a checagem de chave estrangeira de um pedido novo e podiam gerar impasse; passaram a `FOR NO KEY UPDATE`, sempre em ordem de id.
- A revisão mostrava um total quando havia item indisponível sem preço no carrinho.
- Salvar outro campo do SKU desfazia um preço aprovado por outra pessoa enquanto o formulário estava aberto.

## Desempenho (laboratório)

Build de produção servido localmente, Pixel 7 emulado, rede de 1,6 Mbit/s com 150 ms de latência, CPU 4x mais lenta. O cache já estava aquecido pela verificação de idade feita no mesmo contexto. Isso não substitui dados de campo.

| Página                           | TTFB   | LCP    | CLS | Transferido | JavaScript |
| -------------------------------- | ------ | ------ | --- | ----------- | ---------- |
| `/loja`                          | 151 ms | 244 ms | 0   | 121 KB      | 2 KB       |
| `/loja/produto/remedin-amburana` | 151 ms | 264 ms | 0   | 109 KB      | 2 KB       |
| `/loja/carrinho`                 | 151 ms | 240 ms | 0   | 175 KB      | 2 KB       |

A loja funciona sem JavaScript: filtros, volumes, carrinho e envio são links e formulários.

## Quantitativos

- Catálogo: 10 rótulos, 19 SKUs; 18 com preço de referência, 0 com preço da loja, 0 com estoque contado (banco recém-importado e prévia).
- Prévia Docker: 0 pedidos.
- Banco local de desenvolvimento, depois dos testes manuais: 4 pedidos em "recebido", todos com pagamento `not_started`; 0 pedidos de cursos ou Clube criados.

## Bloqueios reais

Para receber pedidos públicos (fase de solicitações):

1. Provedor de verificação de idade contratado e adaptador escrito (`05`).
2. Condições da solicitação incluídas nos Termos, com razão social e CNPJ, e validação jurídica (`05`).
3. Preços aprovados e estoque contado pela equipe no painel.
4. Tabela de frete ou decisão de abrir só com retirada.
5. Prazo de guarda das solicitações definido (`05`).
6. Destinatário de `STORE_ORDERS_EMAIL` confirmado e SMTP configurado. Sem SMTP a loja funciona, mas ninguém é avisado de novos pedidos.
7. Foto da Orgânica Jatobá e preço da Defumada 200 mL com a Remedin (`02`).
8. Configurar `AGE_VERIFICATION_PROVIDER` na Vercel, o que abre a loja.

Para pagamentos reais, além dos itens acima: conta PJ aprovada pelo Asaas para o segmento e a construção do caminho de pagamento descrito em `06`, que não foi iniciada.
