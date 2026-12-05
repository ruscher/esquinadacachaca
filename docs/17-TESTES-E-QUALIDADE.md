# Testes e qualidade

## Comandos

| Comando         | O que faz                                                        | Resultado em 05/12/2026                                 |
| --------------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| `pnpm check`    | `astro check` (TypeScript estrito, `exactOptionalPropertyTypes`) | 0 erros, 0 avisos                                       |
| `pnpm lint`     | Biome (lint + formatação + imports)                              | sem achados                                             |
| `pnpm test`     | Vitest: unitários e integração (PostgreSQL + gateway falso)      | 57 de 57 passaram                                       |
| `pnpm test:e2e` | Build de produção + Playwright                                   | 48 de 48 passaram em Chromium, Chromium móvel e Firefox |
| `pnpm build`    | Build da Vercel                                                  | concluído                                               |
| `pnpm audit`    | Vulnerabilidades                                                 | ver `12-SEGURANCA-E-LGPD.md`                            |

Pré-requisito para `test` e `test:e2e`: PostgreSQL local (`docker compose up -d db`). Os testes recriam bancos próprios (`esquina_test`, `esquina_e2e`); o nome precisa terminar em `_test`/`_e2e`, senão o setup se recusa.

## Cobertura por tipo

- **Unitários (43):** vetores oficiais da RFC 6238 (TOTP), hash e verificação de senha, cifra do segredo 2FA com detecção de adulteração, CPF e CNPJ (inclusive alfanumérico, com dígitos conferidos por implementação independente), valores em reais (com teste de ida e volta sobre 2.000 valores gerados), texto rico contra 5 entradas hostis, CSV contra fórmulas, slugs.
- **Integração (19):** pagamentos (14, ver `10-TESTES-FINANCEIROS.md`) e uploads (5: JPEG vira AVIF/WebP sem metadados e é apagado; PHP disfarçado, SVG com script e arquivo vazio recusados; nomes com `..` recusados).
- **Ponta a ponta (52 execuções):** painel com 2FA abrindo as 23 telas, edição de notícia, atividade e configurações refletida no site, recusa de atividade aberta sem preço, editor sem acesso a financeiro/usuários/pedidos/auditoria (403), envio de foto sem Blob com mensagem explícita; 17 páginas com axe WCAG 2.2 AA e sem erros de console/CSP (Chromium e Firefox); conteúdo pedido pela cliente (chamadas, Diego presente, Cid ausente dos fundadores, sem "Dia do Cachaceiro", sem "R$ 350", e-mail oficial); 404; cabeçalhos de segurança; menu móvel com Esc e navegação; visualizador da galeria por teclado; formulário de contato; busca de notícias; painel exige sessão (inclusive caminho codificado); login errado sem revelar a conta; POST de outra origem recusado (403); cron e webhook sem segredo recusados; compra com Pix até a confirmação; link de pedido adulterado → 404.

## Navegadores

| Navegador                              | Situação                                                                                                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium (Chrome/Edge) desktop e móvel | Testado                                                                                                                                                         |
| Firefox                                | Testado                                                                                                                                                         |
| WebKit (Safari, iOS)                   | **Não testado aqui:** o WebKit do Playwright exige `libicu74`, ausente no Manjaro. Rodar `pnpm test:e2e --project=webkit` em Ubuntu/CI ou testar em iPhone real |
| Safari real, Android real              | Não testados                                                                                                                                                    |

## Testes visuais

`scripts/capture-screens.mjs` gera capturas de página inteira em 360x800, 390x844, 768x1024, 1366x768, 1920x1080, 2560x1440 e 3440x1440 (`docs/screenshots/`). A revisão encontrou e corrigiu: rolagem horizontal em 320-390 px (e-mail longo, grade da história, parceiros), foto repetida na página inicial, letra capitular aplicada à citação, foto de topo de Cursos competindo com o título. Verificação final: nenhuma rolagem horizontal em 320, 360, 390 e 768 px nas 16 páginas testadas.

## Painel

Além do teste automático, verificado manualmente no navegador: criação do administrador pelo script, login, ativação obrigatória do 2FA (código conferido contra implementação independente em Python) e painel com alertas de configuração.
