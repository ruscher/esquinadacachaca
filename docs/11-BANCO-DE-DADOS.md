# Banco de dados

PostgreSQL (desenvolvido e testado no 18). Esquema em `src/db/schema.ts` (Drizzle ORM 0.45), migrações em `database/migrations/` (`pnpm db:generate`, `pnpm db:migrate`).

## Tabelas

| Grupo      | Tabela                                         | Finalidade                                                                                                            |
| ---------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Acesso     | `users`                                        | Equipe: e-mail, nome, hash scrypt da senha, papel, segredo TOTP cifrado, último passo TOTP usado                      |
|            | `sessions`                                     | Sessões do painel; id = SHA-256 do token do cookie; expira em 12 h ou 2 h sem uso                                     |
|            | `password_resets`                              | Tokens de redefinição (hash, 1 h, uso único)                                                                          |
|            | `rate_limits`                                  | Contadores por janela (login, 2FA, formulários, checkout); chave com hash do IP/e-mail                                |
|            | `audit_logs`                                   | Ações administrativas (quem, o quê, item, detalhes sem dados pessoais)                                                |
| Conteúdo   | `media`                                        | Fotos (pipeline ou upload): variantes AVIF/WebP, dimensões, texto alternativo, ponto focal                            |
|            | `pages`, `settings`                            | Textos institucionais e documentos de configuração (contato, início, clube, cursos, pagamentos)                       |
|            | `founders`, `partners`, `gallery_items`        | Fundadores, parceiros, galeria                                                                                        |
|            | `posts`, `post_categories`                     | Pingou Notícia                                                                                                        |
|            | `menu_categories`, `menu_items`                | Cardápio                                                                                                              |
|            | `activities`                                   | Cursos, eventos e experiências (situação, vagas, preço em centavos, parcelas)                                         |
| Comércio   | `customers`                                    | Compradores (CPF/CNPJ único, id no Asaas, data de anonimização)                                                       |
|            | `orders`                                       | Pedidos (curso/evento ou Clube), valor em centavos, reserva, aceite dos termos e da maioridade, hash do token do link |
|            | `payments`                                     | Cobranças do Asaas e seu estado atual                                                                                 |
|            | `payment_events`                               | Eventos do webhook (id único, tentativas, erro)                                                                       |
|            | `refunds`                                      | Estornos solicitados (valor, motivo, quem)                                                                            |
| Visitantes | `contact_messages`, `newsletter_subscriptions` | Mensagens e interesse em cursos; newsletter com versão e data do consentimento                                        |

Restrições: valores positivos, parcelas 1-12, atividade aberta exige preço, pedido de atividade exige atividade, chaves estrangeiras com `restrict` em dados comerciais e mídia em uso. Índices nos filtros usados (pedidos por atividade/situação/reserva, eventos pendentes, datas de publicação).

Papéis e permissões ficam no código (`src/lib/auth.ts`), não em tabelas: são quatro papéis fixos, e mudar permissões é uma decisão de projeto que passa por revisão.

Entidades sugeridas e não criadas: `order_items` (cada pedido tem um item), `registrations` (o pedido é a inscrição), `reservations` (reserva de mesa não aprovada), `experiences` (é um tipo de atividade), `roles`/`permissions` (no código), `banners` (o topo é configurável em Configurações → Página inicial).

## Dados de exemplo

`database/seed.ts` insere o conteúdo real do site (idempotente: não sobrescreve edições). Os testes geram compradores fictícios (CPFs sintéticos, e-mails `@example.com`); nenhum dado pessoal real.

## Backup, restauração e retenção

Ver `20-MANUTENCAO-E-BACKUP.md`. Retenção: mensagens 2 anos após o atendimento (botão no painel); dados de pedidos pelo prazo fiscal; newsletter até o cancelamento; anonimização de cliente no painel (pedido LGPD).
