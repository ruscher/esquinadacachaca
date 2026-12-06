# Desempenho

## Decisões

- Páginas renderizadas no servidor e guardadas na CDN da Vercel por 1 dia (com revalidação em segundo plano por 7 dias); qualquer alteração no painel limpa o cache por etiqueta (`public`). Páginas de pedido, envios de formulário, buscas e painel nunca são cacheadas; a página de uma atividade ou do Clube vai ao cache só no GET, que não tem dados pessoais. O cron de 15 min limpa o cache quando uma notícia agendada entra no ar ou uma atividade começa, termina ou fecha inscrições.
- Cerca de 2 KB de JavaScript por página; nenhum framework no navegador; menu, cabeçalho e animações em CSS.
- Fotografias AVIF/WebP em 6 larguras com `sizes` por contexto, dimensões declaradas, imagem principal com prioridade alta e demais com carregamento tardio; arquivos com hash e cache imutável.
- Fonte Manrope auto-hospedada, subconjunto latino pré-carregado (24 KB), `font-display: swap`.
- Mapa de terceiros só por clique; nenhum script de terceiros.
- Consultas ao banco com índices e em paralelo; pool de 5 conexões por instância, compatível com pooler.

## Medição de laboratório (05/12/2026)

Condições: build de produção servido localmente (`scripts/serve-build.mjs`, **sem compressão HTTP e sem CDN**), Chromium emulando Pixel 7, rede ~1,6 Mbps com 150 ms de latência, CPU 4× mais lenta, banco local. Script: `node scripts/measure-vitals.mjs`.

| Página            | LCP    | CLS | Transferido | JS   |
| ----------------- | ------ | --- | ----------- | ---- |
| `/`               | 0,90 s | 0   | 587 KB      | 2 KB |
| `/restaurante`    | 2,64 s | 0   | 487 KB      | 2 KB |
| `/fundadores`     | 2,65 s | 0   | 483 KB      | 2 KB |
| `/cursos`         | 2,54 s | 0   | 461 KB      | 2 KB |
| `/clube`          | 2,26 s | 0   | 404 KB      | 2 KB |
| `/pingou-noticia` | 2,80 s | 0   | 498 KB      | 2 KB |
| `/galeria`        | 1,63 s | 0   | 400 KB      | 2 KB |
| `/contato`        | 0,62 s | 0   | 155 KB      | 2 KB |

HTML comprimido (gzip -9): 10,7 KB na página inicial, 5,9 a 7,4 KB nas demais. Na Vercel, HTML, CSS e SVG seguem comprimidos e servidos da borda; a expectativa (inferência, não medida) é LCP abaixo de 2,5 s também nas páginas internas, cuja maior parte do tempo é a foto de topo (~200 KB em AVIF).

## Não medido

- Lighthouse: rodar no PageSpeed Insights após publicar.
- Dados de campo (CrUX/Search Console): só existirão com tráfego real.
- INP: o site quase não tem JavaScript; medir em campo.
