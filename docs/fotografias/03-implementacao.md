# Fotografias 3: implementação

## Arquivos

| Arquivo                                                               | Mudança                                                                                                         |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `scripts/photos.json`                                                 | Raiz `fotosNovas` (`../Fotos`) e a entrada `torresmo-cobre`                                                     |
| `scripts/process_photos.py`                                           | Perfil `finished`, para imagens entregues já editadas                                                           |
| `src/data/photos.json`, `public/images/photos/torresmo-cobre-*`       | Manifesto e 8 derivados gerados por `pnpm photos`                                                               |
| `src/pages/index.astro`                                               | Seção Restaurante usa `torresmo-cobre`; em coluna única o quadro tem proporção 4:3                              |
| `src/pages/restaurante.astro`                                         | Trio em uma lista ordenada: `torresmo-cobre`, `copo-garrafa`, `anotacoes`                                       |
| `src/pages/a-esquina.astro`                                           | Cartão Restaurante usa `torresmo-cobre`                                                                         |
| `database/content.ts`                                                 | Padrões de instalação nova: galeria com o torresmo na posição da panelinha e 5 fotos no fim; capa `salao-amplo` |
| `database/photo-refresh.ts`                                           | Atualização única de bancos já preenchidos, com prévia e reversão                                               |
| `package.json`                                                        | Script `db:photo-refresh`                                                                                       |
| `tests/integration/photo-refresh.test.ts`, `tests/e2e/photos.spec.ts` | Regressão da atualização e das quatro rotas                                                                     |

A mídia `charcutaria-panela` e `charcutaria-detalhe` continua no catálogo e no banco: o painel ainda pode usá-las e a reversão precisa delas.

## Derivados

`pnpm photos` rodou sobre o catálogo completo (64 entradas) e reconstruiu só `torresmo-cobre`; nenhum arquivo foi removido. Saída: AVIF e WebP em 480, 768, 1080 e 1086 px (a largura do original, sem ampliação), sRGB, sem EXIF, XMP ou ICC. Pesos: AVIF 15, 32, 55 e 53 KB; WebP 31, 67, 110 e 106 KB. Um checkout limpo serve as imagens sem os originais.

## Instalações existentes

O seed não troca o que já existe no banco, então a troca em `content.ts` só vale para instalações novas; ao criar a galeria de uma instalação nova, o seed grava o registro da atualização como já aplicada, para que ela nunca desfaça a curadoria feita depois no painel. `pnpm db:photo-refresh` leva os bancos semeados antes da 1.1.0 ao mesmo estado, numa transação que trava as linhas lidas até gravar:

1. troca a panelinha do álbum O espaço pelo torresmo, na mesma posição;
2. acrescenta ao fim do álbum as cinco fotos novas que ainda não estiverem nele (ocultas também contam como presentes);
3. troca a capa de `/restaurante` só se ainda for a padrão (`charcutaria-detalhe`).

Fica como está, e é listado como conflito: item da panelinha com legenda, oculto, repetido ou com o arquivo substituído no painel; torresmo já presente no álbum; capa padrão com o arquivo substituído ou outra capa escolhida no painel.

A execução é registrada em `settings` na chave `photo-refresh-torresmo`, com cada linha alterada. Por isso roda uma única vez: execuções seguintes não mudam nada, e duas execuções simultâneas esperam o mesmo registro.

```sh
pnpm db:photo-refresh --preview   # o que mudaria (ou o que já mudou), sem gravar
pnpm db:photo-refresh             # aplica
pnpm db:photo-refresh --revert    # desfaz o registrado
```

## Ordem de implantação

A atualização não roda no seed. A Vercel roda `drizzle-kit migrate`, `database/seed.ts` e `astro build` antes de promover a nova versão, e durante esse tempo a versão anterior, que não tem os arquivos `torresmo-cobre-*`, continua servindo o mesmo banco. Por isso:

1. publicar a nova versão (o seed só sincroniza a mídia `torresmo-cobre`; a versão anterior não a usa);
2. com a nova versão no ar, rodar `pnpm db:photo-refresh` com a `DATABASE_URL` de produção.

Na prévia em Docker, se o banco é anterior à 1.1.0, o passo 2 é `docker compose --profile site run --rm site-migrate node database/photo-refresh.ts`. Não há alternativa temporária no código: `picture()` e o trio de `/restaurante` falham alto se a mídia faltar.

## Reversão

- Dados primeiro: `pnpm db:photo-refresh --revert` com a `DATABASE_URL` do ambiente. Volta só as linhas que ainda têm exatamente o que a atualização gravou; uma linha editada depois no painel (legenda, visibilidade, álbum, ordem, foto, capa, arquivo substituído) fica e é registrada em `kept`. O registro fica marcado `reverted`, e a atualização não roda de novo.
- Código depois: publicar a versão anterior só quando nenhuma linha usar mais a mídia `torresmo-cobre`: sem `gallery-swap` em `kept` e sem o torresmo escolhido no painel como capa, foto de notícia ou item de galeria. Caso contrário, remover ou trocar essa foto no painel antes, porque a versão anterior não tem os arquivos do torresmo.
- Derivados: os arquivos `torresmo-cobre-*` podem ficar; nada os carrega sem as referências.
