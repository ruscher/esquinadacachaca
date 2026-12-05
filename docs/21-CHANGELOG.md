# Histórico de alterações

## 05/12/2026 (branch `dev-ruscher`)

- Novo site em Astro 7 com PostgreSQL, substituindo a página única estática do Netlify.
- Identidade do manual: logos vetoriais extraídos dos PDFs, verde institucional no lugar do dourado, marrom preservado, cobre nos detalhes, padrão de alambiques, Manrope no lugar da Gilroy (pendente de licença).
- 63 fotografias tratadas (ensaio, espaço, galeria Momentos, parceiros) em AVIF e WebP.
- Alterações da cliente: chamada "Comida brasileira harmonizada com cachaça", restaurante "Comida brasileira harmonizada com as melhores cachaças do Brasil", Cid Faria fora dos Fundadores e Diego Peixoto Jacob incluído, cursos sem valor e com "Fique atento à nossa agenda de cursos exclusivos.", blog "Pingou Notícia", e-mail contato@esquinadacachacadf.com.br, "Dia do Cachaceiro" removido.
- Pagamento online pelo Asaas: cursos, eventos e experiências com controle de vagas; assinatura mensal do Clube; Pix, cartão (fatura hospedada) e boleto; webhook idempotente e conciliação.
- Painel com papéis, 2FA, conteúdo, agenda, pedidos, reembolsos, financeiro, mensagens, newsletter, usuários e auditoria.
- Segurança (CSP por hash, cabeçalhos, limites de tentativa, sessões com hash) e LGPD (consentimento, retenção, anonimização).
- Revisão independente de segurança e pagamentos: 23 achados corrigidos (estorno duplicado, reativação de assinatura cancelada, expirações antecipadas, reservas repetidas sem pagamento, reescrita de cadastro por CPF, conciliação resiliente, permissões de configurações, bloqueio de login por terceiros, reuso simultâneo do código 2FA, entre outros).
- Testes: 66 de unidade/integração e 52 ponta a ponta.
