# Loja: pedidos, frete e atendimento

## Jornada do cliente

1. **Entrada** só para maiores de 18 anos em qualquer página da loja (`05-maioridade-e-privacidade.md`).
2. **Vitrine** (`/loja`): busca, filtros por produtor, madeira, linha, volume, preço confirmado e disponibilidade; comparação de até 3 rótulos.
3. **Rótulo** (`/loja/produto/<slug>`): volume, quantidade, consulta de entrega por CEP, retirada, rótulos parecidos. Volume indisponível oferece perguntar pelo WhatsApp quando volta.
4. **Carrinho** (`/loja/carrinho`): itens com preço confirmado e itens "sob consulta" juntos; subtotal conhecido e pendências.
5. **Envio** (`/loja/checkout`): retirada ou entrega, contato (e-mail ou telefone), nome completo, CPF e data de nascimento, endereço só na entrega, revisão, aceite das condições e da regra de maioridade na entrega. Botão **Enviar pedido sem pagamento**.
6. **Recibo e acompanhamento** (`/loja/pedido/<protocolo>`): **Pedido recebido · aguardando análise**, itens, histórico, orçamento quando houver, confirmar interesse e cancelar.

## Regras de valores

- Tudo é recalculado no servidor. A revisão leva uma impressão digital do que o cliente viu (itens, preços, quantidades, recebimento, CEP, frete). Se algo mudar até o envio, o pedido não é gravado e a revisão volta atualizada.
- Item sem preço confirmado ou sem estoque contado entra como "a confirmar". A tela mostra o subtotal conhecido e a quantidade de pendências, nunca um total.
- Frete desconhecido aparece como "frete a calcular", nunca "grátis".
- O total só aparece quando todos os preços e o frete são conhecidos.

## Situações do pedido

| Situação                             | Quem muda                     | Efeito                                                                                       |
| ------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------------- |
| Pedido recebido · aguardando análise | envio do cliente              | entra na fila do painel                                                                      |
| Em análise pela equipe               | equipe                        | sinaliza que alguém está atendendo                                                           |
| Aguardando informações suas          | equipe, com mensagem          | o cliente vê o que falta                                                                     |
| Orçamento enviado                    | equipe                        | valores, mensagem e validade; reserva opcional                                               |
| Interesse confirmado                 | cliente (ou equipe, com nota) | não é compra nem cobrança; vale até a validade, que a equipe pode renovar com novo orçamento |
| Cancelado                            | cliente ou equipe             | libera reservas                                                                              |
| Expirado                             | automático, após a validade   | vale para orçamento e interesse confirmado; libera reservas                                  |

O acompanhamento expira orçamentos vencidos ao ser aberto, e o cron faz o mesmo. Não depende de horário.

## Frete e retirada

Configurado em **Loja → Frete e retirada**:

- **Retirada na Esquina:** liga ou desliga, com instruções exibidas na ficha e no envio.
- **Tabela de entrega:** faixas de CEP com peso máximo, preço e prazo em dias úteis. Vale a faixa ativa mais barata que cobre o CEP e o peso total.
- **Faixa bloqueada:** recusa entrega naquele trecho, mesmo que outra faixa o cubra. O cliente pode escolher retirada.
- **Sem faixa ou sem peso conhecido:** o pedido é aceito com "frete a calcular" e a equipe orça à mão.
- **CEP de origem:** registrado para a futura integração com transportadora. Nenhuma transportadora está integrada e nenhuma cobertura ou prazo foi inventado: a tabela começa vazia.

## Manual de atendimento (painel)

Permissões: **administração** e **operacional** atendem pedidos, estoque e frete; só a **administração** muda preços.

1. **Loja → Pedidos** mostra a fila, os contadores e os filtros por situação, período, parceiro, SKU e busca. **Exportar CSV** respeita os filtros e não inclui dados de contato.
2. Abra o pedido. Consulte o CPF com a data de nascimento na consulta pública da Receita Federal (link no painel), confira o nome e a idade e clique em **Maioridade conferida**. Sem isso não há orçamento; se não conferir, cancele. Depois confira os itens, o preço de hoje e o estoque livre de cada SKU.
3. Responda:
   - **Pedir informação** quando faltar algo. A mensagem aparece para o cliente.
   - **Enviar orçamento** com valor dos produtos, frete (na entrega), validade e mensagem: prazo, forma de entrega e o que está incluído. Marque **Reservar** para segurar as garrafas contadas até a validade.
   - **Registrar interesse confirmado** quando o cliente confirmar por telefone ou WhatsApp.
   - **Cancelar** com motivo; as reservas voltam.
4. Fale com o cliente pelo e-mail ou telefone do pedido. A loja não gera links de WhatsApp com dados do pedido; ao usar o WhatsApp, cite só o protocolo.
5. Na retirada ou entrega, confira documento com foto de um adulto e não deixe garrafas desacompanhadas. Se a conferência falhar, não entregue e registre o motivo no cancelamento.

Sem SMTP, nenhum e-mail sai. O pedido continua no painel, e o detalhe mostra "Equipe avisada: não". Com SMTP e `STORE_ORDERS_EMAIL`, a equipe recebe um aviso por pedido (até 5 tentativas, repetidas pelo cron). O cliente não recebe e-mail: ele guarda o protocolo e o link pessoal mostrados ao enviar, e a equipe responde pelo telefone ou e-mail do pedido.

## Preços e estoque

- **Loja → Aprovar preços** lista os SKUs em que o preço da loja difere da referência do parceiro. Marcar e confirmar copia a referência exata. Se a referência mudar entre a prévia e a confirmação, nada é gravado. Cada aprovação fica na auditoria com valor anterior e novo.
- **Loja → Produtos e estoque** permite editar texto, foto, publicação e ordem do rótulo; preço (só administração), venda ativa, mínimo, peso e medidas do SKU; e registrar movimentos de estoque. O alerta de estoque mínimo aparece no topo da lista.
