# Design system

Tudo está em `src/styles/global.css` (camadas `reset`, `tokens`, `base`, `layout`, `utilities`) e nos estilos com escopo de cada componente Astro.

## Tokens

| Grupo      | Tokens                                                                                                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cores      | `--green-900` `#1E3926`, `--green-800` `#1E4B26`, `--green-700`, `--green-100`, `--copper` `#D36916`, `--copper-ink` `#A4500F`, `--copper-light` `#E8955A`, `--coffee` `#38251C`, `--wood` `#75523B`, `--cream` `#F5F0E6`, `--cream-200`, `--cream-muted`, `--warm-white` `#FCFAF6`, `--ink` `#242820`, `--danger`, `--success` |
| Tipografia | `--font-sans` (Manrope), escala fluida `--step--1` a `--step-5` com `clamp()`                                                                                                                                                                                                                                                   |
| Espaço     | `--space-2xs` a `--space-2xl` (fluidos), `--gutter`, `--page-max` 1320px, `--measure` 66ch                                                                                                                                                                                                                                      |
| Forma      | `--radius-s` 4px, `--radius-m` 10px; sombras `--shadow-soft`, `--shadow-lift`                                                                                                                                                                                                                                                   |
| Movimento  | `--ease-out`; animações só com `prefers-reduced-motion: no-preference`                                                                                                                                                                                                                                                          |
| Foco       | `--focus-ring` (anel creme + cobre escuro), visível em todo elemento focável                                                                                                                                                                                                                                                    |

## Contraste medido (WCAG 2.2)

| Combinação                          | Razão  | Uso permitido                                |
| ----------------------------------- | ------ | -------------------------------------------- |
| Texto `#242820` sobre creme         | 13,2:1 | Todo texto                                   |
| Madeira `#75523B` sobre creme       | 6,1:1  | Texto secundário                             |
| Cobre escuro `#A4500F` sobre creme  | 4,95:1 | Rótulos pequenos                             |
| Cobre `#D36916` sobre creme         | 3,2:1  | Somente linhas, ícones e texto acima de 24px |
| Creme sobre verde `#1E3926`         | 11,1:1 | Texto sobre faixas verdes                    |
| Cobre claro `#E8955A` sobre verde   | 5,3:1  | Rótulos sobre verde                          |
| Branco quente sobre verde `#1E4B26` | 9,6:1  | Botão principal                              |

O teste automático (axe WCAG 2.2 AA) não encontrou violação de contraste nas 17 páginas públicas.

## Componentes

| Componente                                                    | Arquivo                                            | Notas                                                                               |
| ------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Botões `.button`, `--light`, `--ghost`, `--small`, `--danger` | `global.css`                                       | Área mínima de toque 48px (40px no tamanho pequeno)                                 |
| Links de ação `.text-link`                                    | `global.css`                                       | Sublinhado em cobre                                                                 |
| Campos `.field`, `.check`, `.notice`                          | `global.css`                                       | Erros com `aria-invalid` e `aria-describedby`                                       |
| `Picture`                                                     | `src/components/Picture.astro`                     | `<picture>` AVIF + WebP, `srcset`, largura/altura (sem CLS), ponto focal por classe |
| `Logo`                                                        | `src/components/Logo.astro`                        | Vetores oficiais via máscara                                                        |
| `Header`, `Footer`                                            | `src/components/`                                  | Menu móvel com Popover API (sem JS)                                                 |
| `PageHero`                                                    | `src/components/PageHero.astro`                    | Topo das páginas internas, com trilha de navegação                                  |
| `ActivityCard`, `PostCard`, `MenuList`, `VisitInfo`           | `src/components/`                                  | Cartões e blocos reutilizados                                                       |
| `CheckoutForm`, `InterestForm`                                | `src/components/`                                  | Formulários de compra e de interesse                                                |
| Painel                                                        | `src/layouts/Admin.astro`, `src/components/admin/` | `Field`, `MediaPicker`, `OrderStatus`                                               |

## Regras

- Sem estilos inline (a CSP bloqueia); pontos focais de fotos usam classes `.fx-*`/`.fy-*` em passos de 10%.
- Uma camada de profundidade por grupo; cartões só onde agrupam conteúdo clicável.
- Cobre comunica detalhe, nunca ação: ações são verdes ou creme.
