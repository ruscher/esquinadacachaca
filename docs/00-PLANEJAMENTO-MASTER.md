# Planejamento

Objetivo: substituir o site estático da Esquina da Cachaça por um site com identidade do manual, conteúdo editável, pagamento online e painel, aplicando as alterações pedidas pela cliente em 02/12/2026.

## Decisões de arquitetura

| Tema         | Decisão                                                                         | Motivo                                                                                                       |
| ------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Framework    | Astro 7, saída `server`, adaptador Vercel                                       | Pedido do projeto; HTML no servidor com quase zero JS                                                        |
| Renderização | Todas as páginas no servidor, públicas em cache de CDN com limpeza por etiqueta | O conteúdo vem do banco e muda pelo painel; o cache dá velocidade de site estático                           |
| Banco        | PostgreSQL + Drizzle ORM, driver postgres.js                                    | Pedido do projeto; transações com trava de linha para vagas                                                  |
| Validação    | Zod 4                                                                           | Pedido do projeto                                                                                            |
| Pagamentos   | Asaas por cobrança/fatura hospedada e assinatura                                | Cartão fora do nosso servidor; Pix com QR na página                                                          |
| Autenticação | Própria: scrypt, sessões com hash, TOTP                                         | Sem dependência extra; requisitos de 2FA e revogação                                                         |
| Imagens      | Pipeline Python (Pillow) para as fotos do ensaio; sharp para uploads            | Tratamento por perfil e variantes com hash; o serviço de imagens do Astro não foi usado em tempo de execução |
| Estilo       | CSS com camadas e tokens, sem framework                                         | Pedido do projeto; leve                                                                                      |
| Testes       | Vitest, Playwright, axe-core, gateway Asaas falso                               | Pedido do projeto                                                                                            |

Estrutura: `src/pages` (rotas públicas, `admin/`, `api/`), `src/components`, `src/layouts`, `src/lib` (regras: autenticação, checkout, sincronização de pagamentos, mídia, conteúdo), `src/db` (esquema), `database/` (migrações, seed, criação de administrador), `scripts/` (marca, fotos, build local, capturas, medição), `tests/`. Pastas sugeridas `services/`, `utils/`, `types/` e `schemas/` não foram criadas: cada regra mora no módulo que a usa em `src/lib`.

## Fases

| Fase                | Situação                                                                  |
| ------------------- | ------------------------------------------------------------------------- |
| 1 Diagnóstico       | Concluída                                                                 |
| 2 Fundação          | Concluída                                                                 |
| 3 Interface pública | Concluída                                                                 |
| 4 Painel            | Concluída                                                                 |
| 5 Pagamentos        | Implementada e testada com gateway falso; homologação no sandbox pendente |
| 6 Validação         | Concluída nos ambientes disponíveis (ver `17`)                            |
| 7 Publicação        | Preparada; depende de contas (`15`, `16`)                                 |
| 8 Entrega           | Esta documentação                                                         |
