# Auditoria e tratamento de imagens

## Fontes (somente leitura; nenhum original foi alterado)

Os caminhos abaixo são da pasta do projeto, fora deste repositório; `pnpm photos` só roda onde esses originais estão.

| Conjunto                    | Local                                 | Quantidade               | Observação                                                                                           |
| --------------------------- | ------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| Ensaio profissional         | `docs/Fotos/`                         | 72 JPEG 3072x4608 (sRGB) | Ambiente, acervo, barris, rótulos, equipe, charcutaria, drinks, revista                              |
| Fotos do espaço (celular)   | `docs/Sem título*.jpg`                | 12 JPEG 960x1280         | Letreiro, alambique, Sala de Blend, escada, salão verde, cozinha                                     |
| Retrato de Diego            | `docs/foto do diego.jpg`              | 1                        | 1066x1600                                                                                            |
| Galeria antiga (originais)  | `ESQUINA DA CACHAÇA/INSUMOS/IMG_*`    | 20 HEIC/JPEG             | Pescarias, eventos, premiações, entrevistas                                                          |
| Logos de parceiros          | `imagens/`, raiz                      | 4 PNG                    | ANPAQ, Lamparina, Esquina Mineira, Remedin                                                           |
| Imagens geradas por IA      | raiz (`Gemini_Generated_Image_*`)     | 6                        | **Não usadas** (não são fotos reais)                                                                 |
| Torresmo em panela de cobre | `Fotos/Firefly_gpt-image_*467326.png` | 1 PNG 1086x1448          | Edição no Adobe Firefly indicada pela casa; exceção à regra acima, ver `fotografias/02-curadoria.md` |

## Classificação e seleção

64 itens catalogados em `scripts/photos.json` (id, arquivo, categoria, perfil de tratamento, ponto focal, texto alternativo): ambiente (13), bebidas (10), barris (4), pessoas (4), gastronomia (3), detalhes (3), fundadores (3 retratos), momentos (20), parceiros (4). Do ensaio, sequências quase idênticas foram reduzidas à melhor tomada.

## Tratamento (`scripts/process_photos.py`)

Perfis suaves, porque o ensaio já é quente e saturado:

| Perfil   | Ajuste                                                                                       | Aplicado a                               |
| -------- | -------------------------------------------------------------------------------------------- | ---------------------------------------- |
| interior | sombras +6%, contraste +4%, saturação -5%, leve correção do amarelo (vermelho -1%, azul +3%) | salão, prateleiras, barris               |
| food     | contraste +7%, saturação +4%, leve aquecimento                                               | charcutaria, drinks, revista             |
| portrait | sombras +5%, contraste +3%, saturação -3%                                                    | pessoas e retratos                       |
| phone    | autocontraste 0,4%, contraste +5%, saturação +6%, aquecimento                                | fotos de celular                         |
| archive  | autocontraste 0,3%, saturação +2%                                                            | galeria Momentos                         |
| finished | sem ajuste de cor ou contraste                                                               | imagens entregues já editadas (torresmo) |
| logo     | sem ajuste, transparência preservada                                                         | logos de parceiros                       |

Pipeline: orientação EXIF, conversão para sRGB pelo perfil ICC, recorte (retratos de Clayton e João a partir da foto da equipe), tratamento, redução com Lanczos e nitidez leve, exportação **AVIF (q50) e WebP (q80)** em 480, 768, 1080, 1440, 1920 e 2400 px (maior lado limitado a 2400 px; 1600 px para o álbum Momentos). Metadados removidos (inclusive GPS). Nomes com hash do conteúdo, servidos com cache imutável. Saída: `public/images/photos/` (78 MB, 64 fotos) e `src/data/photos.json` (manifesto lido pelo seed).

Reexecutar: `pnpm photos` (refaz só o que mudou) e depois `pnpm db:seed` (atualiza as variantes no banco). A troca do torresmo está em [`fotografias/`](fotografias/).

## No site

- `<picture>` com AVIF, WebP e `sizes` por contexto; `width`/`height` sempre presentes (CLS 0 medido).
- Imagem principal com `fetchpriority="high"` e carregamento imediato; demais com `loading="lazy"`.
- Ponto focal por foto, editável no painel (Fotografias).
- Textos alternativos descritivos em todas as fotos, editáveis no painel.

## Uploads pelo painel

`src/lib/media.ts`: o arquivo é decodificado pelo sharp (que funciona como verificação de tipo), limitado a 4 MB e 60 megapixels, reorientado, convertido para sRGB, sem metadados, e gravado em AVIF e WebP nas mesmas larguras. Armazenamento: Vercel Blob em produção; pasta `.data/uploads` em desenvolvimento.
