# Arquitetura da informação

## Navegação principal

A Esquina · Restaurante · Cursos · Agenda · Clube · Pingou Notícia · Contato · botão "Reservar mesa" (WhatsApp). O rodapé repete o mapa completo, inclui páginas secundárias e os links legais.

## Mapa do site

| Rota                                                                                                    | Conteúdo                                                                                                               | Origem dos dados                                         |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `/`                                                                                                     | Topo com fotografia, conceito, restaurante, espaços, fundadores, cursos/agenda, Clube, Pingou Notícia, galeria, visita | Configurações, fundadores, atividades, notícias, galeria |
| `/a-esquina`                                                                                            | História, espaços, personalidade da marca, fundadores, parceiros                                                       | Página "a-esquina"                                       |
| `/restaurante`                                                                                          | Proposta, harmonização (Diego), cardápio, visita                                                                       | Página "restaurante", cardápio                           |
| `/cardapio`                                                                                             | Cardápio para celular (destino do QR Code)                                                                             | Cardápio                                                 |
| `/bar-lamparina`, `/emporio`                                                                            | Textos dos espaços                                                                                                     | Páginas                                                  |
| `/fundadores`                                                                                           | Trajetórias                                                                                                            | Fundadores                                               |
| `/cursos`, `/cursos/[slug]`                                                                             | Agenda de cursos, formações, inscrição e pagamento                                                                     | Atividades tipo curso                                    |
| `/agenda`, `/agenda/[slug]`                                                                             | Eventos e experiências                                                                                                 | Atividades tipo evento/experiência                       |
| `/clube`                                                                                                | Benefícios e assinatura mensal                                                                                         | Configuração "clube"                                     |
| `/pingou-noticia`, `/pingou-noticia/[slug]`                                                             | Notícias, categorias (`?categoria=`), busca (`?q=`), paginação                                                         | Notícias                                                 |
| `/galeria`                                                                                              | Álbuns O espaço e Momentos, com visualizador                                                                           | Galeria                                                  |
| `/parceiros`                                                                                            | Parceiros por categoria e convite                                                                                      | Parceiros                                                |
| `/contato`                                                                                              | Canais, formulário, mapa sob demanda                                                                                   | Configuração "site"                                      |
| `/pedido/[código]?t=`                                                                                   | Situação do pedido, Pix, fatura                                                                                        | Pedido (link privado)                                    |
| `/privacidade`, `/cookies`, `/termos`, `/cancelamento`, `/reembolso`, `/consumo-responsavel`            | Políticas                                                                                                              | Páginas                                                  |
| `/newsletter/cancelar`                                                                                  | Cancelamento por link assinado                                                                                         | Newsletter                                               |
| `/admin/...`                                                                                            | Painel (ver `19-MANUAL-ADMINISTRATIVO.md`)                                                                             |                                                          |
| `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`                                                  | Indexação e instalação                                                                                                 |                                                          |
| `/api/asaas/webhook`, `/api/cron/payments`, `/api/newsletter`, `/api/interesse`, `/api/pedido/[código]` | Integrações                                                                                                            |                                                          |

## Jornadas

- **Conhecer e visitar:** início → A Esquina / Restaurante → Contato (mapa, WhatsApp, Waze).
- **Inscrever-se:** início ou Cursos → página do curso → formulário → Pix (QR na página) ou cartão/boleto (fatura Asaas) → página do pedido → e-mail de confirmação.
- **Assinar o Clube:** Clube → formulário → primeira mensalidade → confirmação.
- **Sem turma aberta:** página do curso ou Cursos → "Quero ser avisado" (fica em Mensagens no painel).
