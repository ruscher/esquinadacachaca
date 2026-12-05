# SEO e migração de URLs

## Implementado

- Título e descrição por página (notícias e atividades com campos próprios no painel); `canonical` absoluto; Open Graph e Twitter Card com imagem da página ou imagem padrão da marca.
- `sitemap.xml` dinâmico (páginas fixas, notícias publicadas, atividades públicas) e `robots.txt` (bloqueia `/admin`, `/api`, `/pedido`, `/newsletter`).
- Dados estruturados (JSON-LD): `Restaurant`/`BarOrPub` na página inicial (endereço, geolocalização, contato, redes); `NewsArticle` + `BreadcrumbList` nas notícias; `Person` nos fundadores; `Course` e `Event` (com oferta e disponibilidade) nas atividades.
- Trilhas de navegação visíveis; URLs em português sem acentos; páginas de busca e de paginação com `noindex`.
- Termos trabalhados no texto real: Esquina da Cachaça, Centro Cultural Etílico, comida brasileira, harmonização com cachaça, cachaça de alambique, cursos, Brasília, Asa Norte.

## Migração

O site antigo era uma página única com âncoras (`/#restaurante`, `/#blog`...): âncoras não chegam ao servidor, então a página inicial continua respondendo e cada seção existe como página própria. Redirecionamentos 301 em `vercel.json`: `/index.html` → `/`, `/blog` → `/pingou-noticia`, `/fundador` → `/fundadores`.

## A fazer após a publicação

1. Google Search Console: verificar o domínio por registro TXT no DNS (sem tocar em outros registros) e enviar `https://esquinadacachacadf.com.br/sitemap.xml`.
2. Perfil da Empresa no Google: conferir nome, endereço, horário, telefone e o site.
3. Google Analytics: não instalado. Se a cliente quiser, só com banner de consentimento (ver `12-SEGURANCA-E-LGPD.md`).
4. Atualizar o link da bio do Instagram e do Facebook.
