# Loja: maioridade e privacidade

## Verificação de idade

Toda rota sob `/loja` passa pelo middleware (`src/middleware.ts`). Sem uma verificação válida, a pessoa vai para `/loja/idade`. Isso vale para vitrine, fichas, carrinho, envio, acompanhamento e links diretos. As únicas exceções são as três páginas da própria verificação. Uma caixa "Tenho 18 anos" ou uma data digitada não contam.

Fluxo (`src/lib/age-gate.ts`):

1. `/loja/idade` cria um estado aleatório (cookie de 10 minutos, só em `/loja/idade`) e envia a pessoa ao provedor.
2. O provedor devolve uma credencial em `/loja/idade/retorno`. O servidor confere assinatura, emissor, destinatário (o domínio do site), estado, validade e identificador.
3. Uma credencial é aceita uma só vez: o banco guarda o hash do identificador com restrição de unicidade.
4. Maior de 18: o cookie `loja_idade` (aleatório, `HttpOnly`, 7 dias) passa a valer e a pessoa volta à página que pediu. Menor de 18: página de recusa (403), sem acesso. Credencial inválida: página de erro (400).

Guardamos só o provedor, a data da verificação, a validade e o hash da credencial. Nada de documento, selfie, biometria ou data de nascimento. O cron apaga verificações vencidas.

### Provedor

O código define a interface `AgeProvider` (`start` e `verify`). O único provedor implementado é o **simulador**, para testes e a prévia Docker. Ele assina as próprias credenciais e **não roda na Vercel**, mesmo que a variável peça.

| `AGE_VERIFICATION_PROVIDER`  | Comportamento                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| ausente ou qualquer valor    | Loja fechada: `/loja/idade` explica que a verificação não está disponível e oferece o Empório; links "Loja" somem do site |
| `simulator` (fora da Vercel) | Testes e prévia: a página do simulador oferece "maior" ou "menor"                                                         |

**Pendente para produção:** contratar um provedor de verificação de idade com documentação verificável (credencial assinada, emissor, destinatário e validade), escrever o adaptador e validar com a orientação vigente da ANPD sobre aferição de idade e com o jurídico. Até lá, a loja fica fechada em produção.

## Entrega e retirada

O envio exige o aceite de que a retirada ou o recebimento será feito por maior de 18 anos com documento com foto. O manual de atendimento (`04-pedidos-e-frete.md`) orienta conferir o documento e não deixar garrafas desacompanhadas.

## Dados pessoais

| Dado                         | Onde                        | Por quê                                               | Retenção                                     |
| ---------------------------- | --------------------------- | ----------------------------------------------------- | -------------------------------------------- |
| Nome, e-mail ou telefone     | `store_orders`              | Responder à solicitação                               | **a definir** (sem regra automática)         |
| Endereço e CEP               | `store_orders` (só entrega) | Orçar e fazer a entrega                               | **a definir**                                |
| Observação do cliente        | `store_orders`              | Atendimento                                           | **a definir**                                |
| Consentimento de novidades   | `store_orders` (sim ou não) | Saber se pode enviar novidades                        | junto com o pedido                           |
| E-mail do aviso de reposição | `restock_alerts`            | Avisar a volta do rótulo, com versão do consentimento | até o aviso; antes dele, pedido pelo Contato |
| Carrinho                     | `store_carts`               | Lembrar os itens                                      | apagado após 30 dias sem uso                 |
| Resultado da verificação     | `age_verifications`         | Provar a maioridade sem guardar documento             | apagado ao vencer (7 dias)                   |

Não pedimos CPF nesta fase. O CSV de pedidos não leva dados de contato, e a auditoria registra ações e valores, nunca dados pessoais.

**Pendente:** definir com o jurídico o prazo de guarda das solicitações e como atender pedidos de acesso e exclusão. Hoje a exclusão de um pedido é manual, no banco.

## Proteções da área

- Acompanhamento do pedido: o protocolo sozinho não abre nada. O link pessoal leva um token aleatório. O banco guarda só o hash dele. Na primeira visita o token sai da URL e vai para um cookie `HttpOnly` limitado ao caminho daquele pedido, também quando a visita passa antes pela verificação de idade.
- `/loja` inteira: `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`, fora do sitemap e bloqueada no `robots.txt`. O cache de rotas do Astro fica desligado.
- Formulários: proteção de origem do Astro (CSRF); honeypot e limite de tentativas no envio do pedido; limite de tentativas no aviso de reposição; validação no servidor com Zod.
- Painel: 2FA, permissões `store` e `prices` verificadas no servidor em cada página, auditoria de cada ação.

## Textos legais

O link "condições da solicitação" aponta para `/termos`. O pedido guarda a versão (data de atualização da página) aceita. **Pendente:** incluir em Termos as condições próprias da solicitação: o que é e não é a solicitação, validade do orçamento, cancelamento, entrega só a adultos, identificação da vendedora com razão social e CNPJ. Também falta validar com o jurídico antes de abrir a loja.
