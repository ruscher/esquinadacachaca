# Fotografias 4: validação

## Capturas

Mesmo banco e mesmas dimensões antes e depois; capturas por seção, Chromium, `deviceScaleFactor` 1 (Firefox também capturado, sem diferença de layout).

| Comparação                                                          | Larguras             |
| ------------------------------------------------------------------- | -------------------- |
| [Home, Restaurante, celular](capturas/home-restaurante-celular.jpg) | 360, 390, 768        |
| [Home, Restaurante, desktop](capturas/home-restaurante-desktop.jpg) | 899, 900, 1440, 2560 |
| [Restaurante, trio](capturas/restaurante-trio.jpg)                  | 390, 900, 1440       |
| [Restaurante, capa](capturas/restaurante-capa.jpg)                  | 390, 1440, 2560      |
| [Galeria, O espaço](capturas/galeria-espaco.jpg)                    | 1440                 |

A 899 px a home empilha e o quadro 4:3 mostra a panela inteira; a 900 px vira duas colunas e a proporção 3:4 da foto define a altura da linha. Título e botões ficam fora da imagem em todas as larguras. Nenhuma rota tem rolagem horizontal em 360 a 2560 px.

## Comandos

| Comando                                             | Resultado                                                                                                                                                                                      |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                    | Sem mudanças                                                                                                                                                                                   |
| `pnpm check`                                        | 0 erros, 0 avisos, 0 dicas                                                                                                                                                                     |
| `pnpm lint`                                         | 172 arquivos (código e Markdown), sem apontamentos                                                                                                                                             |
| `pnpm test`                                         | 6 arquivos, 95 testes passando                                                                                                                                                                 |
| `pnpm test:e2e` (Chromium, Chromium móvel, Firefox) | 62 testes passando, axe WCAG 2.2 AA sem violações em `/`, `/a-esquina`, `/restaurante`, `/galeria`                                                                                             |
| `pnpm test:e2e --project=webkit`                    | Não roda neste sistema: o WebKit do Playwright exige `libicu74` (pendência 16 de `23-PENDENCIAS-E-VALIDACOES.md`)                                                                              |
| `pnpm serve:build`                                  | `/`, `/restaurante`, `/galeria`, `/a-esquina`, `/bar-lamparina` com 200; rolando até cada imagem, todas decodificam (21 na home, 45 na galeria), sem resposta 4xx nem erro ou aviso de console |

Os testes novos cobrem: imagem certa, `currentSrc`, `naturalWidth > 0` depois de rolar até a imagem, texto alternativo, ausência da foto antiga, abertura independente na home, ampliação da galeria por teclado (Enter, legenda, Escape, foco devolvido), quadro do celular sem rolagem horizontal, cartão de `/a-esquina`, e a atualização do banco em instalação nova e existente, cada edição do painel que ela preserva, falha no meio (nada gravado), execuções simultâneas, execução repetida e reversão com e sem edições posteriores.

## Desempenho

Laboratório com `scripts/measure-vitals.mjs`: Pixel 7 emulado, latência 150 ms, 1,6 Mbit/s, CPU 4× mais lenta, sem cache, sem compressão. Versão anterior e nova servidas lado a lado, cada uma com seu banco, três medições intercaladas; mediana.

| Página         | LCP antes | LCP depois | Transferido antes | Transferido depois | CLS |
| -------------- | --------- | ---------- | ----------------- | ------------------ | --- |
| `/`            | 880 ms    | 884 ms     | 587 KB            | 431 KB             | 0   |
| `/restaurante` | 2644 ms   | 2068 ms    | 487 KB            | 372 KB             | 0   |
| `/galeria`     | 1640 ms   | 1684 ms    | 400 KB            | 410 KB             | 0   |
| `/a-esquina`   | 1596 ms   | 1588 ms    | 283 KB            | 283 KB             | 0   |

`/restaurante` passou para dentro da meta de 2,5 s com a capa horizontal mais leve. Na home o LCP é o texto do horário (depende da fonte), não a foto. Na galeria, +44 ms e +10 KB vêm das cinco fotos novas no fim do álbum, carregadas sob demanda.

O navegador escolhe a menor variante que cobre largura × densidade: no destaque da home, 768 px em 1440@1×, 1080 px em 360@3×, 1086 px (a maior) em 1440@2×. O `sizes` do trio (18vw no desktop) superestima a coluna em telas grandes e leva a 768 px onde 480 px bastaria em 768@2× e 1440@2×; isso já era assim.

## Pendências

- WebKit (Safari, iOS) segue sem teste automatizado neste sistema.
- A capa de `/restaurante` e a de `/a-esquina` mostram o mesmo salão em ângulos vizinhos; trocável no painel.
