# Loja: diagnóstico e decisões

Ponto de partida: `main` na versão 1.1.1 (merge 486eb95), em produção na Vercel com banco Neon. A loja foi desenvolvida no ramo `loja` e publicada na versão 1.2.0, fechada ao público até haver provedor de verificação de idade.

## O que a loja faz nesta fase

Um adulto verificado escolhe garrafas da Remedin, volume e quantidade, opta por retirada ou entrega, revisa e envia uma **solicitação sem pagamento**. Recebe um protocolo (`LJ-` + 8 caracteres) e um link pessoal para acompanhar a resposta. A equipe responde pelo painel (`/admin/loja`) com orçamento por escrito. Nada é cobrado, reservado ou despachado no envio.

## Domínio

O domínio vigente é `esquinadacachacadf.com.br` (com "cachaca"). A loja fica em `/loja` no mesmo site, sem subdomínio, sem mudança de DNS, canônicos ou e-mail institucional. O nome da pasta local (`esquinadacaca.com.br`) não é o domínio.

## O que já existia e foi reutilizado

| Recurso                                            | Uso na loja                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| Layout, `Picture.astro`, pipeline de fotos e mídia | Vitrine, ficha do rótulo, carrinho                               |
| Autenticação, papéis, 2FA e auditoria do painel    | Permissões `store` e `prices`; toda ação da loja é auditada      |
| Limite de tentativas, honeypot, CSP por hash       | Envio do pedido                                                  |
| Envio de e-mail (opcional)                         | Aviso à equipe                                                   |
| Configurações por documento (`settings`)           | Retirada, CEP de origem, validade do orçamento                   |
| Validação de CPF (`src/lib/tax-id.ts`)             | Dígitos do CPF no envio do pedido                                |
| Cron da Vercel (`/api/cron/payments`)              | Expira orçamentos vencidos e repete avisos à equipe que falharam |

## Por que a loja tem tabelas próprias

O modelo de `orders` atende cursos e Clube: exige cliente com CPF/CNPJ, forma de cobrança e valor positivo. Uma solicitação com preço ou frete em aberto não cabe nele sem enfraquecer essas regras. A loja usa `store_orders`, que não tem cobrança e trava `payment_status` e `shipment_status` em `not_started` por restrição no banco.

## Decisões do dono

- **Maioridade:** sem provedor contratado. A equipe confere o CPF e a data de nascimento de cada pedido na Receita Federal antes do orçamento, e o documento com foto na entrega (`05-maioridade-e-privacidade.md`).
- **Fotos:** a Remedin (João) autorizou o uso das fotos oficiais.
- **Prévia:** a loja pode ser mostrada na prévia Docker, sem pagamento e com banco local.
- **E-mail:** Email Sending da Cloudflare no plano gratuito, só para a equipe; o cliente não recebe e-mail (`06-asaas-e-vercel.md`).

## Riscos

| Risco                           | Como está tratado                                                                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Venda a menor de idade          | CPF e nascimento validados no envio; orçamento só depois da conferência na Receita, travado também no banco; documento na entrega |
| Preço desatualizado do parceiro | O preço do parceiro é só referência; o da loja começa vazio e só muda por aprovação da administração                              |
| Total enganoso                  | Sem preço ou frete conhecido, a tela mostra subtotal conhecido e "a confirmar", nunca zero                                        |
| Prometer estoque inexistente    | Saldo nunca contado é "desconhecido"; nada é reservado ao adicionar ao carrinho ou enviar                                         |
| Cobrança acidental              | Não existe caminho de cobrança na loja; o banco recusa qualquer situação de pagamento diferente de `not_started`                  |
| Indexação de dados privados     | `/loja` inteira com `noindex`, `no-store`, fora do sitemap e bloqueada no `robots.txt`                                            |
