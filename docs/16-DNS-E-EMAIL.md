# Domínio e e-mail

## Situação verificada (05/12/2026, consulta pública de DNS)

| Domínio                                      | Situação                                                                                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `esquinadacachacadf.com.br`                  | Registrado; DNS no NS1 da Netlify (`dns1-4.p09.nsone.net`); A → 15.229.173.185 e 54.232.119.62 (site antigo no Netlify); **sem MX, sem SPF, sem DMARC** |
| `esquinadacaca.com.br` (nome da pasta local) | Não existe no DNS: não é o domínio do site                                                                                                              |
| `esquinadacachaca.com.br`                    | Registrado por terceiros/sem site (MX nulo, SPF `-all`): não usar                                                                                       |

O e-mail pedido pela cliente, `contato@esquinadacachacadf.com.br`, está configurado no site (contato, rodapé, notificações, dados estruturados, remetente padrão). **A caixa postal não existe ainda**: o domínio não tem MX, então mensagens para esse endereço hoje não são entregues.

## Para criar a caixa e o envio autenticado

1. Escolher o provedor (Google Workspace, Microsoft 365, Zoho Mail ou o e-mail da hospedagem) e criar `contato@esquinadacachacadf.com.br`.
2. No DNS do domínio (hoje no painel da Netlify), **adicionar** sem remover os registros existentes:
   - MX conforme o provedor (ex.: Google `smtp.google.com` prioridade 1);
   - SPF (TXT na raiz): `v=spf1 include:<provedor> ~all` (incluir também o serviço de envio, se diferente);
   - DKIM: o TXT/CNAME gerado pelo provedor;
   - DMARC (TXT em `_dmarc`): começar com `v=DMARC1; p=none; rua=mailto:contato@esquinadacachacadf.com.br` e endurecer para `quarantine` após 2 semanas sem falhas.
3. SMTP para o site: usar o SMTP autenticado do provedor (ou um serviço transacional) e preencher `SMTP_HOST`, `SMTP_PORT` (587 com STARTTLS ou 465), `SMTP_USER`, `SMTP_PASSWORD` na Vercel.
4. Testar: enviar pelo formulário de contato e por uma compra no sandbox; conferir a chegada e os cabeçalhos `spf=pass`, `dkim=pass`, `dmarc=pass`.

## Apontar o domínio para a Vercel

1. Vercel → Domains → adicionar `esquinadacachacadf.com.br` e `www.esquinadacachacadf.com.br`.
2. Com o DNS na Netlify: trocar o registro A da raiz para `76.76.21.21` e o `www` para CNAME `cname.vercel-dns.com` (valores mostrados pela Vercel no momento da configuração). Alternativa: mover o DNS para a Vercel copiando **todos** os registros (MX, TXT, DKIM) antes de trocar os servidores de nome.
3. Manter o site antigo no Netlify até o novo responder no domínio; depois desligar o site no Netlify.

Nenhum registro DNS foi alterado neste trabalho.
