# Histórico de alterações

## 05/12/2026 (branch `dev-ruscher`)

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
