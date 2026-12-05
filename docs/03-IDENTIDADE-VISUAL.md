# Identidade visual

Fonte: `docs/20251201_ESQUINA DA CACHAÇA_c.pdf` (manual, 18 páginas) e `docs/ESQUINA DA CACHAÇA_LOGO.pdf` (12 páginas). Ambos são vetoriais (textos em curvas, sem imagens rasterizadas nas páginas de marca).

## Cores oficiais (manual, p. 16)

| Nome             | HEX       | Pantone | Uso no site                                          |
| ---------------- | --------- | ------- | ---------------------------------------------------- |
| Verde principal  | `#1E3926` | 3435 C  | Cabeçalho, rodapé, faixas institucionais             |
| Verde secundário | `#1E4B26` | 3425 C  | Botões e ações                                       |
| Cobre            | `#D36916` | 876 C   | Linhas, ornamentos, marcadores (nunca texto pequeno) |

Complementares digitais: café `#38251C` (marrom do site antigo preservado), madeira `#75523B`, creme `#F5F0E6`, branco quente `#FCFAF6`, texto `#242820`, cobre para texto `#A4500F` e cobre claro `#E8955A` (sobre verde). Contrastes medidos em `04-DESIGN-SYSTEM.md`.

## Tipografia (manual, p. 17)

O manual define Gilroy Regular e Bold. **Os arquivos da Gilroy não estão nos materiais** (a pasta `INSUMOS/fonte` contém apenas a família Sans Serif FLF) e a Gilroy é comercial. O site usa **Manrope** (licença SIL OFL, auto-hospedada), geométrica e próxima da Gilroy. Pendência: licença web da Gilroy (ver `23-PENDENCIAS-E-VALIDACOES.md`); a troca é uma linha (`--font-sans` em `src/styles/global.css`).

## Logotipos extraídos dos vetores originais

`scripts/extract_brand.py` converte as páginas dos PDFs em SVG (pdftocairo), recorta o desenho (Inkscape) e troca o verde por `currentColor`, então um arquivo serve todas as versões de cor:

| Arquivo                                                                            | Origem               | Uso                                                                |
| ---------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------ |
| `public/brand/logo-casarao.svg`                                                    | LOGO.pdf p. 1        | Marca completa com o casarão (topo da página inicial, rodapé, 404) |
| `public/brand/logo-wordmark.svg`                                                   | Manual p. 12         | Assinatura sem casarão (cabeçalho, painel)                         |
| `public/brand/alambique.svg`                                                       | LOGO.pdf p. 9        | Símbolo do alambique                                               |
| `public/brand/favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` | gerados do símbolo   | Ícones                                                             |
| `public/brand/og-default.jpg`                                                      | gerado da assinatura | Imagem padrão de compartilhamento                                  |
| `public/brand/pattern-unit.webp`                                                   | LOGO.pdf p. 5        | Uma repetição do padrão de alambiques (máscara de 11 KB)           |

As versões verde, branca (creme) e preta são a mesma forma pintada pela cor do texto (CSS `mask` + `background: currentColor`). Proporções preservadas; nenhum redesenho.

## Padrão gráfico

O padrão de alambiques (manual p. 8 e 11; LOGO.pdf p. 5-8) aparece em 6% de opacidade nas faixas verdes (`.patterned`): topo das páginas internas, agenda, valores da marca, rodapé. Nunca sobre fotografias ou textos longos.

## Linguagem

Do manual (p. 9): tradição, cultura, sofisticação, autenticidade, hospitalidade; "uma marca que transforma a cachaça em cultura e o encontro em experiência". O "Q" do logotipo, cujo traço remete ao escoar da cachaça, inspira as linhas de cobre que acompanham títulos e itens.
