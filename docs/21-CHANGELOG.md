# Histórico de alterações

## 1.3.0 (18/12/2026)

- O pedido da loja exige nome completo, CPF e data de nascimento e recusa menores de 18 anos e CPF inválido.
- O orçamento só sai depois que a equipe confere o CPF na Receita Federal e clica em "Maioridade conferida" no painel.
- A entrada da loja é um aviso de venda só para maiores; a loja abre ao público com `STORE_OPEN=true`.
- Foram removidos a confirmação por e-mail ao cliente e os avisos de reposição: o e-mail vai só para a equipe. Um rótulo esgotado oferece perguntar pelo WhatsApp.

## 1.2.0 (18/12/2026)

- Loja em `/loja` com os 10 rótulos da Remedin: vitrine com busca, filtros e comparação, ficha por volume, carrinho, envio de solicitação sem pagamento, recibo com protocolo e acompanhamento por link pessoal.
- Acesso à loja só após verificação de idade por provedor; sem provedor configurado a loja fica fechada e os links somem do site.
- Painel **Loja**: fila de pedidos com filtros e CSV, orçamento por escrito com reserva opcional, aprovação de preços em lote com auditoria, estoque com razão de movimentos, tabela de frete e retirada, avisos de reposição.
- Catálogo versionado em `catalog/remedin.json`, com coletor (`pnpm catalog:check`) e importador que preserva edições do painel (`pnpm catalog:import`).

## 1.1.1 (17/12/2026)

- Funções da Vercel e prévia Docker em Node.js 26 (LTS), com `@astrojs/vercel` 12 e Astro 7.5.
- pnpm 12.29; `pnpm audit` sem vulnerabilidades.
- Bancos de teste sem espera de gravação em disco a cada commit, o que evita travamentos esporádicos das suítes de integração e ponta a ponta.

## 1.1.0 (17/12/2026)

- Restaurante com a porção de torresmo em panela de cobre: destaque da home, trio da página Restaurante, cartão em A Esquina e galeria, no lugar da panelinha de linguiça.
- Capa padrão do Restaurante passa a ser o salão; o trio ganha uma cena de serviço à mesa.
- Galeria O espaço com mais cinco fotos do acervo: torres de barris, mesa, rótulos, balcão e serviço à mesa.
- Bancos já publicados recebem a troca uma única vez por `pnpm db:photo-refresh`, rodado depois da publicação, preservando edições do painel, com prévia e reversão.
- Perfil de tratamento `finished` para imagens entregues já editadas.
- Home no celular: foto do Restaurante em quadro 4:3, sem madeira vazia acima do prato.
- Dependências atualizadas (Astro 7.4.14, sharp, postgres, nodemailer, Playwright, Biome, Manrope) e `pnpm audit` sem vulnerabilidades.

## 1.0.0 (05/12/2026)

- Novo site em Astro 7 com PostgreSQL, substituindo a página única estática do Netlify.
- Identidade do manual: logos vetoriais extraídos dos PDFs, verde institucional no lugar do dourado, marrom preservado, cobre nos detalhes, padrão de alambiques, Manrope no lugar da Gilroy (pendente de licença).
- 63 fotografias tratadas (ensaio, espaço, galeria Momentos, parceiros) em AVIF e WebP.
- Alterações da cliente: chamada "Comida brasileira harmonizada com cachaça", restaurante "Comida brasileira harmonizada com as melhores cachaças do Brasil", Cid Faria fora dos Fundadores e Diego Peixoto Jacob incluído, cursos sem valor e com "Fique atento à nossa agenda de cursos exclusivos.", blog "Pingou Notícia", e-mail contato@esquinadacachacadf.com.br, "Dia do Cachaceiro" removido.
- Pagamento online pelo Asaas: cursos, eventos e experiências com controle de vagas; assinatura mensal do Clube; Pix, cartão (fatura hospedada) e boleto; webhook idempotente e conciliação.
- Painel com papéis, 2FA, conteúdo, agenda, pedidos, reembolsos, financeiro, mensagens, newsletter, usuários e auditoria.
- Segurança (CSP por hash, cabeçalhos, limites de tentativa, sessões com hash) e LGPD (consentimento, retenção, anonimização).
- Pagamentos e acesso: estorno único mesmo com clique duplo, assinatura cancelada ou reembolsada não volta a cobrar, expirações só depois do prazo de reserva, limite de reservas sem pagamento, cadastro por CPF sem sobrescrita, conciliação resiliente, configurações por papel, código 2FA de uso único.
- Pedidos: link do pedido enviado por e-mail na criação; e-mail de confirmação reenviado pela conciliação quando falha; atividade cancelada fecha pedidos abertos e sinaliza os pagos; lista de inscritos com o contato de cada pedido.
- Acesso: 2FA obrigatório também para o financeiro; senha provisória trocada no primeiro acesso; entradas no painel registradas na auditoria; recuperação de senha sem revelar contas.
- Fotografias enviadas pelo painel limitadas a 4 MB (limite de corpo das funções da Vercel).
