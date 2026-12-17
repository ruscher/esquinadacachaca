# Manual do painel administrativo

Endereço: `https://esquinadacachacadf.com.br/admin`

## Acesso

1. Entre com e-mail e senha. Na primeira vez, troque a senha provisória; contas de **Administração** e **Financeiro** precisam ativar a verificação em duas etapas: instale um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, 1Password), toque no link ou digite a chave mostrada e confirme com o código de 6 dígitos.
2. Nos acessos seguintes, depois da senha, digite o código do aplicativo.
3. Esqueceu a senha: "Esqueci minha senha" envia um link válido por 1 hora (exige o e-mail configurado). Sem e-mail configurado, um administrador gera uma senha provisória em Usuários.
4. Perdeu o celular: um administrador usa "Redefinir 2 etapas" no seu usuário.
5. Minha conta: trocar senha (encerra as outras sessões), ver e encerrar sessões.

## Papéis

| Papel              | Pode                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Administração      | Tudo, inclusive usuários, auditoria, anonimização de clientes e preços da loja                                                                               |
| Editor de conteúdo | Notícias, páginas, fundadores, parceiros, cardápio, galeria, fotografias, configurações de contato, início e cursos, cursos e eventos, mensagens, newsletter |
| Operacional        | Cursos e eventos, pedidos e inscrições, mensagens, newsletter, loja (exceto preços)                                                                          |
| Financeiro         | Pedidos, clientes, financeiro, reembolsos, preço e benefícios do Clube, formas de pagamento                                                                  |

## Tarefas do dia a dia

- **Publicar uma notícia:** Pingou Notícia → Nova notícia → título, resumo, texto, imagem de capa (da biblioteca ou nova), categoria, "Publicar em" (vazio = rascunho, data futura = agendada) → Salvar. O site atualiza na hora.
- **Abrir uma turma ou evento:** Cursos e eventos → Nova atividade → tipo (curso aparece em /cursos; evento e experiência em /agenda), título, resumo, descrição, foto, data, local, vagas, preço, parcelas → situação "Inscrições abertas". "Anunciado" mostra sem vender; "Rascunho" esconde.
- **Clientes:** lista com busca, quantidade de pedidos, valor confirmado e acesso ao último pedido.
- **Acompanhar inscrições:** na própria atividade (lista e "Exportar CSV") ou em Pedidos e inscrições (busca por código, nome ou e-mail).
- **Pedido "Pago sem vaga":** alguém pagou depois que a reserva expirou e as vagas acabaram. Abra o pedido e escolha "Liberar vaga extra e confirmar" ou faça o reembolso.
- **Reembolsar:** Pedido → Reembolso → valor (total ou parcial), motivo, confirmar. O Asaas devolve pelo mesmo meio.
- **Cancelar pedido pendente:** Pedido → marcar a confirmação → Cancelar (remove a cobrança aberta no Asaas).
- **Cancelar uma atividade:** mude a situação para Cancelada. Pedidos sem pagamento são cancelados e perdem a cobrança; os pagos aparecem em Pedidos como "aguardando decisão" para reembolso ou nova data.
- **Encerrar assinatura do Clube:** Pedido do Clube → Encerrar assinatura.
- **Cardápio:** crie categorias e depois os itens (descrição, harmonização, preço opcional, foto, disponível). Use `/cardapio` no QR Code das mesas.
- **Fotografias:** envie fotos com uma descrição do que aparece (para quem usa leitor de tela). Ajuste o ponto focal se o recorte cortar algo importante. "Substituir" troca o arquivo em todas as páginas que usam a foto.
- **Galeria:** adicione fotos aos álbuns "O espaço" e "Momentos", altere legenda, ordem e visibilidade.
- **Mensagens:** contatos e pedidos de aviso de cursos. Assunto "Privacidade (LGPD)" deve ser respondido em até 15 dias. Marque como atendida; use "Aplicar retenção" periodicamente.
- **Newsletter:** exporte os inscritos (o arquivo traz o link de cancelamento de cada pessoa, que deve ir em todo envio).
- **Configurações:** contato, endereço, horários, redes; chamada e foto do topo; texto dos cursos (Editor/Administração); Clube (preço, benefícios, adesões abertas), formas de pagamento e prazos de reserva (Financeiro/Administração).
- **Loja:** solicitações, orçamentos, preços, estoque e frete. Manual em `loja/04-pedidos-e-frete.md`.
- **Páginas:** textos institucionais e políticas. Políticas marcadas "Aguardando aprovação" devem ser revisadas pela responsável; um administrador marca a aprovação.

## Painel inicial

Mostra pedidos pendentes, confirmados no mês, recebido no mês, mensagens não atendidas, atividades abertas, notícias publicadas e **alertas** (pagamentos ou e-mail não configurados, pedidos pagos sem vaga, notificações do Asaas com falha, páginas aguardando aprovação).

## Boas práticas

- Cada pessoa tem seu usuário; desative quem sair da equipe (Usuários → desmarcar "Acesso ativo").
- Não compartilhe a tela do código 2FA nem senhas por WhatsApp.
- Toda ação fica registrada em Auditoria.
