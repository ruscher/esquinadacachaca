# Auditoria final

Data: 05/12/2026. Estado: branch `dev-ruscher` do repositório `novo-site/`.

## Critérios de aceite

| Critério                                                     | Situação                                                                           | Evidência                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------ |
| Site antigo inventariado                                     | Feito                                                                              | `01`, `02`                           |
| Conteúdos relevantes migrados                                | Feito                                                                              | seed `database/content.ts`           |
| Alterações da cliente                                        | Feito                                                                              | teste e2e "client-requested content" |
| Amarelo substituído pelo verde; marrom preservado            | Feito                                                                              | `03`, `04`                           |
| Identidade oficial aplicada (logos vetoriais, padrão, cores) | Feito; fonte Gilroy pendente de licença                                            | `03`                                 |
| Fotos reais tratadas e otimizadas                            | Feito (63)                                                                         | `05`                                 |
| Diego apresentado; Cid fora dos fundadores                   | Feito                                                                              | `/fundadores`, teste e2e             |
| "Dia do Cachaceiro" e "R$ 350" removidos                     | Feito                                                                              | teste e2e                            |
| Pingou Notícia                                               | Feito                                                                              | `/pingou-noticia`                    |
| E-mail oficial no site                                       | Feito; caixa postal não existe (sem MX)                                            | `16`                                 |
| Painel administrativo                                        | Implementado; telas, edições e permissões testadas de ponta a ponta                | `19`, `17`                           |
| Formulários                                                  | Funcionais e testados                                                              | e2e                                  |
| Pagamentos validados no sandbox                              | **Não**: validados contra gateway falso; falta chave sandbox                       | `08`, `10`                           |
| Webhooks testados                                            | Contra gateway falso e via HTTP                                                    | `10`                                 |
| Experiência mobile                                           | Sem rolagem horizontal; menu testado                                               | `17`                                 |
| Links quebrados                                              | Rotas internas verificadas (todas 200/404 esperados)                               | `17`                                 |
| Build de produção                                            | Funciona                                                                           | `17`                                 |
| Vulnerabilidades críticas sem tratamento                     | `cross-spawn` (ferramenta da Vercel, não usada pelo site) aguardando versão madura | `12`                                 |
| Documentação                                                 | Este conjunto                                                                      | `docs/`                              |

## Implementado × testado × homologado × produção

| Funcionalidade             | Implementado | Testado                                                           | Homologado      | Em produção |
| -------------------------- | ------------ | ----------------------------------------------------------------- | --------------- | ----------- |
| Site público               | Sim          | Sim (automático)                                                  | Aguarda cliente | Não         |
| Painel                     | Sim          | Sim (automático + manual)                                         | Não             | Não         |
| Checkout Pix/cartão/boleto | Sim          | Gateway falso                                                     | Não (sandbox)   | Não         |
| Assinatura do Clube        | Sim          | Gateway falso                                                     | Não             | Não         |
| E-mail transacional        | Sim          | Não (sem SMTP)                                                    | Não             | Não         |
| Uploads (Vercel Blob)      | Sim          | Processamento e recusas testados em pasta local; Blob não testado | Não             | Não         |

## Riscos conhecidos

- Textos jurídicos são rascunhos: precisam de revisão jurídica e dos dados da empresa (razão social, CNPJ).
- Identificação das pessoas nas fotos do ensaio feita por comparação visual.
- Sem SMTP, confirmações dependem da página do pedido; o painel mostra quais e-mails não saíram.
- Cron no plano Hobby roda uma vez por dia.
