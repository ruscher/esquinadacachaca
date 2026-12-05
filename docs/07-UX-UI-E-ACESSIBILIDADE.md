# UX/UI e acessibilidade

## Direção

Editorial gastronômico: fotografia em página inteira, faixas alternadas creme, branco quente, verde (com o padrão de alambiques) e café na seção do restaurante; títulos grandes em Manrope, textos com no máximo ~66 caracteres por linha; cobre só em detalhes.

## Interações

| Interação                                   | Implementação                                                                           | JavaScript |
| ------------------------------------------- | --------------------------------------------------------------------------------------- | ---------- |
| Menu móvel                                  | Popover API (`popovertarget`): abre, fecha com Esc e toque fora                         | Nenhum     |
| Cabeçalho que fica sólido ao rolar (início) | `animation-timeline: scroll()`; sem suporte (Firefox) o cabeçalho rola junto com o topo | Nenhum     |
| Entrada de fotografias                      | `animation-timeline: view()` com `prefers-reduced-motion`                               | Nenhum     |
| Visualizador da galeria                     | `<dialog>` com setas, Esc, toque/arraste; sem JS os links abrem a foto                  | ~1 KB      |
| Mapa                                        | Carregado do OpenStreetMap só ao clicar                                                 | ~0,3 KB    |
| Copiar Pix e link                           | Clipboard API com retorno em `role="status"`                                            | ~0,5 KB    |
| Situação do pedido                          | Consulta a cada 10 s enquanto pendente, recarrega quando muda                           | ~0,5 KB    |

Total de JavaScript por página: cerca de 2 KB.

## Acessibilidade (WCAG 2.2 AA)

- HTML semântico, um `h1` por página, trilha de navegação com `aria-current`, link "Pular para o conteúdo".
- Foco visível em todos os controles; ordem de tabulação natural; `dialog` devolve o foco ao item que o abriu.
- Formulários com `label`, mensagens de erro ligadas por `aria-describedby` e `aria-invalid`; avisos em `role="status"`/`role="alert"`.
- Textos alternativos descritivos; imagens decorativas com `alt=""`; logotipo com nome acessível.
- Contraste verificado (ver `04-DESIGN-SYSTEM.md`); modo de alto contraste do sistema (`forced-colors`) preserva o logotipo.
- Áreas de toque de 44-48 px.

Verificação automática: axe-core (WCAG 2.0/2.1/2.2 A e AA) nas 17 páginas públicas em Chromium e Firefox, **0 violações** (`tests/e2e/public.spec.ts`). Testes manuais com leitor de tela (NVDA, VoiceOver) não foram feitos: pendência listada.

## Responsividade

Mobile first, sem rolagem horizontal verificada em 320, 360, 390 e 768 px; capturas em 360, 390, 768, 1366, 1920, 2560 e 3440 px em `docs/screenshots/`.
