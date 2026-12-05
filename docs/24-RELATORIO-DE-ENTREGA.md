# Relatório de entrega

## 1. Resumo

O novo site da Esquina da Cachaça está implementado em `novo-site/` (branch `dev-ruscher`, 7 commits): site público editorial com a identidade do manual, 63 fotografias reais tratadas, painel administrativo com papéis e verificação em duas etapas, inscrições e assinatura do Clube com pagamento pelo Asaas, segurança e LGPD. Todos os testes automáticos passam. A publicação e os pagamentos reais dependem de contas e credenciais da cliente.

## 2. Diagnóstico do site antigo

Página única estática no Netlify, sem backend, formulários sem gravação (WhatsApp), vídeo de 3,2 MB no topo, conteúdo desatualizado (abertura 13/09, Dia do Cachaceiro, R$ 350), e-mail pessoal, imagens ilustrativas (renders) e textos alternativos genéricos. Detalhes em `01`.

## 3. Antigo × novo

|                | Antigo                  | Novo                                                    |
| -------------- | ----------------------- | ------------------------------------------------------- |
| Conteúdo       | Fixo no HTML/JS         | Editável no painel                                      |
| Páginas        | 1 com âncoras           | 17 rotas públicas + notícias, atividades, pedido        |
| Pagamento      | WhatsApp                | Pix, cartão e boleto pelo Asaas; assinatura mensal      |
| Cursos         | Preço fixo, sem agenda  | Agenda com vagas, inscrição, interesse                  |
| Blog           | Modal                   | Pingou Notícia com categorias, busca e compartilhamento |
| Identidade     | Dourado, Playfair/Inter | Verde, cobre, café; logos oficiais; Manrope             |
| JS por página  | 49 KB em 10 arquivos    | ~2 KB                                                   |
| Acessibilidade | Sem verificação         | axe WCAG 2.2 AA sem violações                           |
| SEO            | Básico                  | Canonical, sitemap, robots, JSON-LD                     |

## 4. Alterações da cliente

Todas feitas (ver `21-CHANGELOG.md`). A chamada do restaurante teve a concordância corrigida. O endereço de e-mail informado com espaço foi normalizado para `contato@esquinadacachacadf.com.br`. Cid Faria saiu da seção Fundadores; a história de origem continua citando as duas famílias, por decisão do responsável.

## 5. Funcionalidades

Ver `06` (mapa), `09` (fluxos de pagamento), `19` (painel).

## 6. Tecnologias

Astro 7.4, TypeScript 6 estrito, CSS com camadas, Drizzle ORM 0.45, PostgreSQL 18, Zod 4, sharp 0.35, nodemailer 10, Vercel (adaptador 11, Blob, Cron), Asaas API v3, Vitest 5, Playwright 1.65, axe-core 4.14, Biome 2.6, Python 3.14 + Pillow 13 (pipeline de fotos), Inkscape e Poppler (extração da marca).

## 7. Estrutura

Ver `00-PLANEJAMENTO-MASTER.md` e `README.md`.

## 8 a 11. Situação de pagamentos, banco, e-mail e hospedagem

| Item       | Situação                                                                                     |
| ---------- | -------------------------------------------------------------------------------------------- |
| Pagamentos | Implementado; testado com gateway falso (14 cenários + fluxo no navegador); sandbox pendente |
| Banco      | Esquema e migração prontos; testado em PostgreSQL 18 local; produção pendente                |
| E-mail     | Endereço configurado no site; caixa inexistente (sem MX); SMTP pendente                      |
| Hospedagem | Projeto pronto para a Vercel; build verificado; não publicado; site antigo segue no Netlify  |

## 12 a 14. Testes, desempenho e segurança

66 testes de unidade/integração e 52 ponta a ponta passando (Chromium, Chromium móvel, Firefox); WebKit não executável nesta máquina. LCP de laboratório 0,6 a 2,8 s em celular emulado com rede lenta e sem compressão; CLS 0. Segurança e LGPD em `12`; `pnpm audit` com 2 pacotes de ferramentas aguardando versões maduras.

## 15. Capturas

`docs/screenshots/<largura>x<altura>/` para 360x800, 390x844, 768x1024, 1366x768, 1920x1080, 2560x1440 e 3440x1440 (início, restaurante, fundadores, cursos, clube, contato).

## 16 e 17. Pendências e credenciais

`23-PENDENCIAS-E-VALIDACOES.md`. Credenciais a criar e enviar por canal seguro (nunca por e-mail ou WhatsApp em texto): chave Asaas, token do webhook, segredo de sessão, segredo do cron, SMTP, URL do banco, token do Blob. Todas ficam só nas variáveis de ambiente da Vercel.

## 18 e 19. Execução local e publicação

`README.md` e `15-DEPLOY-VERCEL.md`.

## 20. Recomendações

Homologar o Asaas no sandbox antes de qualquer divulgação; publicar primeiro em Preview com o domínio temporário da Vercel; revisar as políticas com advogado; cadastrar cardápio e primeira turma antes do lançamento; plano Pro da Vercel para a conciliação frequente; roadmap em `22`.
