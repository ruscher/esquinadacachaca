# Segurança e LGPD

## Controles implementados

| Ameaça (OWASP)           | Proteção                                                                                                                                                                          | Onde                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| XSS                      | Templates Astro escapam por padrão; texto rico do painel escapado antes de virar HTML, links só `https://`, `mailto:` ou relativos; CSP por hash sem `unsafe-inline`              | `src/lib/richtext.ts`, `astro.config.mjs`     |
| CSRF                     | `security.checkOrigin` do Astro recusa POST de formulário de outra origem (teste e2e: 403); cookie de sessão `SameSite=Strict`                                                    | config, `src/lib/auth.ts`                     |
| SQL injection            | Consultas parametrizadas do Drizzle; buscas `ILIKE` com curingas escapados                                                                                                        | `src/lib/content.ts`                          |
| IDOR                     | Pedido do cliente só com código + token aleatório (hash no banco, comparação em tempo constante); ids do painel validados e protegidos por papel                                  | `src/lib/order-access.ts`, `src/lib/admin.ts` |
| Força bruta              | 6 tentativas por e-mail e 30 por IP a cada 15 min no login; 6 no TOTP; limites em checkout, contato, interesse, newsletter e redefinição de senha                                 | `src/lib/rate-limit.ts`                       |
| Acesso administrativo    | Middleware exige sessão em todas as rotas `/admin` pelo padrão da rota; cada página confere a permissão do papel; administradores precisam de 2FA                                 | `src/middleware.ts`                           |
| Sessões                  | Token aleatório de 256 bits, só o hash no banco, cookie `__Host-` `HttpOnly` `Secure`, expiração absoluta 12 h e por inatividade 2 h, nova sessão após o 2FA, revogação no painel | `src/lib/auth.ts`                             |
| Senhas                   | scrypt (N=2^17, r=8, p=1), mínimo 12 caracteres, troca encerra outras sessões                                                                                                     | `src/lib/crypto.ts`                           |
| 2FA                      | TOTP (RFC 6238) com tolerância de 30 s e proibição de reuso; segredo cifrado (AES-256-GCM, chave derivada de `SESSION_SECRET`)                                                    | `src/lib/crypto.ts`                           |
| Manipulação de preço     | Preço, vagas e formas de pagamento só do banco, dentro de transação com trava de linha                                                                                            | `src/lib/checkout.ts`                         |
| Webhook falso            | Token comparado em tempo constante, limite de tamanho, validação de formato, estado sempre relido do Asaas                                                                        | `src/pages/api/asaas/webhook.ts`              |
| Upload malicioso         | 15 MB, 60 MP, decodificação pelo sharp, só JPEG/PNG/WebP/AVIF, reencodado e sem metadados; nomes gerados pelo servidor                                                            | `src/lib/media.ts`                            |
| Path traversal           | Nenhum caminho vem do usuário; rota de mídia local aceita só `uuid-largura.ext`                                                                                                   | `src/pages/media/[name].ts`                   |
| Open redirect            | Parâmetros de retorno aceitam só caminhos internos (`/admin...` no login; caminhos do site nos formulários)                                                                       | páginas e APIs                                |
| SSRF                     | O servidor só chama o Asaas (URL fixa) e o SMTP configurado; nenhuma URL vem do visitante                                                                                         |                                               |
| Mass assignment          | Esquemas Zod com campos explícitos; campos extras descartados                                                                                                                     | formulários                                   |
| Vazamento de credenciais | Segredos só via `astro:env` (servidor); `.env` no `.gitignore`; gitleaks no commit e no histórico (sem achados)                                                                   |                                               |
| CSV injection            | Células iniciadas por `= + - @` neutralizadas nas exportações                                                                                                                     | `src/lib/csv.ts`                              |
| Clickjacking             | `frame-ancestors 'none'` e `X-Frame-Options: DENY`                                                                                                                                | config, middleware                            |

Cabeçalhos: CSP, HSTS (2 anos), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Robots-Tag` e `Cache-Control: no-store` no painel.

Dependências: `pnpm audit` em 05/12/2026 após correções: restam `cross-spawn` (crítico/alto) e `minimatch` (baixo), ambos de ferramentas de build/CLI da Vercel; as versões corrigidas têm menos de 7 dias e a política do projeto espera esse prazo. `cross-spawn` vai no pacote da função via `@vercel/oidc`, mas só é executado pela CLI local da Vercel, não pelo site. Ação: adicionar os overrides `cross-spawn: ^7.1.1` e `minimatch: ^11.0.10` após 06/12/2026.

## LGPD

| Requisito                  | Implementação                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Minimização                | Contato: nome, e-mail, telefone opcional, mensagem. Compra: nome, e-mail, celular, CPF/CNPJ (exigido pelo Asaas). Sem data de nascimento: maioridade por declaração |
| Finalidade e base legal    | Informadas junto aos formulários e na Política de Privacidade                                                                                                       |
| Consentimento de marketing | Newsletter só com caixa marcada; versão e data do consentimento gravadas; cancelamento por link assinado em cada envio                                              |
| Cookies                    | Somente o de sessão do painel (essencial). Sem analytics. O mapa (terceiro) só carrega por clique                                                                   |
| Direitos do titular        | Assunto "Privacidade (LGPD)" no contato, destacado no painel com prazo de 15 dias; anonimização de cliente no painel (mantém registros fiscais sem identificação)   |
| Retenção                   | Mensagens: exclusão 2 anos após o atendimento (botão no painel). Pedidos: prazo fiscal. Sessões e limites: limpeza automática pelo cron                             |
| Logs                       | Auditoria sem dados pessoais; eventos do webhook sem token de cartão; nenhum dado de cartão no sistema                                                              |

## Consumo responsável

Aviso no rodapé de todas as páginas, página `/consumo-responsavel`, declaração de maioridade obrigatória na compra, aviso de documento com foto nas atividades, empório sem venda online de bebidas. Os textos jurídicos aguardam aprovação (`23-PENDENCIAS-E-VALIDACOES.md`).
