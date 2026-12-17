# Fotografias 1: auditoria

Ponto de partida da troca da foto do Restaurante pela porção de torresmo em panela de cobre.

## Fotos antigas em uso

| Mídia                 | Original       | Assunto                                   | Onde aparecia                                                                                                             |
| --------------------- | -------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `charcutaria-panela`  | `DSC01897.jpg` | Linguiça fatiada em panelinha de alumínio | `/` (seção Restaurante), `/restaurante` (trio), `/a-esquina` (cartão Restaurante), `/galeria` (álbum O espaço, posição 8) |
| `charcutaria-detalhe` | `DSC01910.jpg` | Close da mesma linguiça                   | Capa padrão de `/restaurante` (`pages.cover_id`), também imagem de compartilhamento da página                             |

A home lê a foto por slug no código; a galeria e as capas vêm do banco (`gallery_items`, `pages`). O seed só cria a galeria quando ela está vazia e não troca capas existentes, então mudar apenas `database/content.ts` deixaria instalações existentes com a foto antiga.

## Originais disponíveis

| Material                                    | Situação                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `../Fotos/` (acervo novo)                   | 72 arquivos `DSC018xx`/`DSC019xx`, todos idênticos byte a byte (SHA-256) aos de `../docs/Fotos/` |
| `../docs/Fotos/` (raiz `fotos` do catálogo) | Mesmas 72 fotos; o catálogo usa 24 delas                                                         |
| Original do torresmo                        | `../Fotos/Firefly_gpt-image_… 467326.png`, fora do repositório como os demais originais          |

O torresmo é PNG 1086×1448, RGB, sem perfil ICC (sRGB implícito) e sem metadados. O nome do arquivo indica uma edição feita no Adobe Firefly (modelo gpt-image) com o pedido "deixar apenas o prato de torresmo sobre a mesa, tirar também os escritos".

Todas as 63 origens do catálogo estavam presentes, os hashes batiam com `src/data/photos.json` e os 528 derivados existiam: `pnpm photos` podia rodar com o catálogo completo, reconstruindo só o que mudasse.

## Capturas iniciais

Mesmo banco descartável semeado pelo código anterior, mesmas dimensões das capturas finais (360×800, 390×844, 768×1024, 899×1000, 900×1000, 1440×900, 2560×1080). As comparações estão em [`capturas/`](capturas/) e em [04-validacao.md](04-validacao.md). Nenhuma rota tinha rolagem horizontal.

Medição inicial: LCP de `/restaurante` em 2,64 s no celular emulado (acima da meta de 2,5 s), com 487 KB transferidos.
