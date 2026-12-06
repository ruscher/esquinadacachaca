# Auditoria do site antigo

Escopo: diretório `Site/` da pasta do projeto, fora deste repositório (cópia publicada em esquinadacachacadf.com.br, hospedado no Netlify) e o rascunho `bkup/`. Auditoria feita em 05/12/2026 sobre os arquivos; o site em produção respondeu com o mesmo HTML.

## Inventário técnico (encontrado)

| Item                         | Situação encontrada                                                                                                                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estrutura                    | Uma única página (`index.html`, 941 linhas), 11 folhas CSS (4.479 linhas), 10 scripts JS (1.148 linhas), `favicon.svg`, `video.mp4` (1280x720, 10 s, 3,2 MB), 25 imagens WebP em `img/` e 20 em `img/galeria/` |
| Frameworks                   | Nenhum: HTML, CSS e JavaScript sem build                                                                                                                                                                       |
| Dependências externas        | Google Fonts (Inter e Playfair Display), OpenStreetMap (iframe), links para WhatsApp, Google Maps e Waze                                                                                                       |
| Rotas                        | Somente âncoras na mesma página (`#inicio`, `#o-esquina`, `#produtos`, `#galeria`, `#parceiros`, `#fundadores`, `#clube`, `#cursos`, `#emporio`, `#blog`, `#contato`)                                          |
| Backend, banco, autenticação | Inexistentes                                                                                                                                                                                                   |
| Formulários                  | "Quero ser fundador" e newsletter: validação no navegador; o primeiro abre o WhatsApp com o texto, o segundo só mostra "Inscrito" sem gravar nada                                                              |
| Pagamentos                   | Inexistentes (Clube anunciado a R$ 89/mês, adesão pelo WhatsApp)                                                                                                                                               |
| SEO                          | `title`, `description`, `og:*` básicos; sem canonical, sitemap, robots, dados estruturados; palavra-chave "Goiás" incorreta (o endereço é Brasília/DF)                                                         |
| Analytics                    | Nenhum                                                                                                                                                                                                         |
| Hospedagem                   | Netlify (cabeçalho `server: Netlify`, DNS em NS1 `dns*.p09.nsone.net`)                                                                                                                                         |
| E-mail                       | Domínio sem registro MX; contato publicado era o e-mail pessoal de um sócio, em outro domínio                                                                                                                  |

## Problemas identificados

- **Desempenho:** vídeo de 3,2 MB em autoplay como fundo do topo; fontes do Google bloqueando renderização; 20 fotos da galeria carregadas em carrossel com JS.
- **Acessibilidade:** 27 imagens com `alt=""` (miniaturas e fundos), textos alternativos genéricos ("Momento 1" a "Momento 20"), estilos inline com cores fixas, contraste do dourado `#D4AF37` sobre creme abaixo de 4,5:1 em textos pequenos.
- **Conteúdo desatualizado:** "Abertura dia 13 de setembro" (data já passada), "Dia do Cachaceiro" (retirado pela cliente), "A partir de R$ 350/mês" nos cursos (retirado), placeholder de telefone com DDD 62.
- **Segurança:** sem CSP nem cabeçalhos de segurança; dados do formulário montados em URL do WhatsApp (sem risco de servidor, mas sem registro).
- **Manutenção:** todo conteúdo em HTML/JS; qualquer alteração exige editar código. Textos dos modais (produtos, fundadores, blog) dentro dos scripts.
- **Imagens ilustrativas:** cinco imagens do espaço eram renders ("imagem ilustrativa"), substituídas no novo site por fotos reais do ensaio.

## Auditoria visual (encontrado)

Paleta: dourado `#D4AF37` como destaque, marrom `#3E2723`/`#2A1A16`, bege `#fffdfa`, verde garrafa `#1B3B2B`. Tipografia Playfair Display (títulos) e Inter (texto). Navegação com 11 âncoras e menu móvel por JS. Hierarquia baseada em cartões arredondados com sombras. Conversão concentrada no WhatsApp.

O marrom foi preservado no novo site como "café" `#38251C`; o dourado foi substituído pelo verde institucional, como pedido.
