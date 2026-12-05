# Pendências e validações

## Dependem da cliente

| #   | Pendência                                                                                                                                          | Impacto                                                              | Como resolver                                                                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1   | Chave do Asaas (sandbox e depois produção)                                                                                                         | Pagamentos online desativados (páginas oferecem WhatsApp)            | Criar conta sandbox, gerar chave, homologar (`10`), depois a chave de produção |
| 2   | Caixa `contato@esquinadacachacadf.com.br` e SMTP                                                                                                   | Sem MX o endereço não recebe; sem SMTP não há e-mails de confirmação | `16-DNS-E-EMAIL.md`                                                            |
| 3   | Conta Vercel, banco PostgreSQL gerenciado, Blob, domínio                                                                                           | Site não publicado                                                   | `15-DEPLOY-VERCEL.md`                                                          |
| 4   | Revisão jurídica das políticas (privacidade, cookies, termos, cancelamento, reembolso, consumo responsável) com razão social e CNPJ do controlador | Textos são rascunhos marcados "aguardando aprovação"                 | Revisar e aprovar no painel (Páginas)                                          |
| 5   | Licença web da Gilroy                                                                                                                              | Site usa Manrope                                                     | Comprar a licença web e enviar os arquivos WOFF2                               |
| 6   | Confirmar quem aparece nas fotos do ensaio (identificados por comparação: Clayton, Diego, João) e autorização de uso de imagem                     | Retratos dos fundadores e textos alternativos                        | Confirmar e, se preciso, trocar no painel                                      |
| 7   | Datas originais das 4 notícias migradas (no site antigo não tinham data)                                                                           | Publicadas com 13/09/2026                                            | Ajustar em Pingou Notícia                                                      |
| 8   | Notícia "Primeira turma de Sommelier de Cachaça" e "abre as portas em 13 de setembro" ainda refletem o período de abertura                         | Conteúdo histórico                                                   | Manter, editar ou despublicar                                                  |
| 9   | CEP do endereço                                                                                                                                    | Ausente nos dados estruturados                                       | Configurações → Contato                                                        |
| 10  | Cardápio (pratos, preços, harmonizações, fotos)                                                                                                    | Restaurante mostra "cardápio em atualização"                         | Cadastrar em Cardápio                                                          |
| 11  | Cursos com data, preço e vagas                                                                                                                     | Página de cursos só com formações e aviso                            | Cadastrar em Cursos e eventos                                                  |
| 12  | Sites oficiais dos parceiros                                                                                                                       | Parceiros sem link                                                   | Parceiros                                                                      |
| 13  | Plano Vercel (Hobby limita o cron a 1 vez por dia)                                                                                                 | Conciliação menos frequente                                          | Plano Pro                                                                      |
| 14  | Instagram de Diego                                                                                                                                 | Card sem rede social                                                 | Fundadores                                                                     |

## Técnicas

| #   | Pendência                                                                                      | Quando                        |
| --- | ---------------------------------------------------------------------------------------------- | ----------------------------- |
| 15  | Overrides `cross-spawn ^7.1.1` e `minimatch ^11.0.10` (versões corrigidas com menos de 7 dias) | Após 06/12/2026               |
| 16  | Testes em Safari/iOS (WebKit não roda neste Manjaro)                                           | Em CI Ubuntu ou aparelho real |
| 17  | Teste com leitores de tela (NVDA, VoiceOver, TalkBack)                                         | Antes do lançamento           |
| 18  | Lighthouse/PageSpeed e dados de campo                                                          | Após publicar                 |
| 19  | Envio real de fotos pelo Vercel Blob                                                           | Após criar o Blob Store       |
