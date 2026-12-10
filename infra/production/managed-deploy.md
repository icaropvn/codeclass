# Deploy com Cloudflare Pages, Render e Neon

## 1. Neon

Crie um banco PostgreSQL no Neon. Use a conexão **direta** do proprietário em
`DATABASE_URL_UNPOOLED` e exporte temporariamente a mesma URL em `DATABASE_URL`
para a carga inicial. Use o mesmo commit no banco e nos dois serviços.

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
```

Em uma sessão `psql` com a conexão direta, crie o usuário da aplicação com
`CREATE ROLE codeclass_api LOGIN PASSWORD '<senha temporária aleatória>';`.
Defina a senha definitiva com **Reset password** no painel do Neon. O comando
`\password` do `psql` envia um verificador que o Neon rejeita.
[Gerenciamento de usuários no Neon](https://neon.com/docs/manage/roles#manage-roles-with-sql).

Conceda os acessos abaixo e repita as concessões após aplicar novas migrações.
Na API, use a URL **com pooling** de `codeclass_api`, com TLS e verificação
do hostname (`sslmode=verify-full`).
[Prisma e pooling no Neon](https://neon.com/docs/guides/prisma).

```sql
BEGIN;
GRANT USAGE ON SCHEMA public TO codeclass_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO codeclass_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO codeclass_api;
REVOKE ALL ON TABLE public._prisma_migrations FROM codeclass_api;
COMMIT;
```

Ao atualizar, aplique as migrações diretas e as concessões antes do deploy manual
no Render. O seed é para o primeiro deploy. Guarde a URL do proprietário somente
no ambiente de manutenção.

## 2. Render

Importe o `render.yaml` como Blueprint. O piloto usa uma instância **Free**, deploy
manual e verificação em `/api/health/ready`.
[Blueprints do Render](https://render.com/docs/blueprint-spec).

- `DATABASE_URL` recebe a URL com pooling da API.
- `FRONTEND_ORIGIN` recebe a origem HTTPS do site, sem barra final.
- Gere um valor com `openssl rand -hex 32` e grave o mesmo valor em
  `PAGES_PROXY_SECRET` no Render e como segredo de produção no Pages.
- Preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER` e
  `SMTP_PASSWORD`. O Render Free bloqueia 25, 465 e 587. Para o Resend, use
  STARTTLS na porta 2587. Para o SendGrid, use STARTTLS na 2525.
  [Limites de SMTP no Render](https://render.com/docs/free),
  [portas SMTP do Resend](https://resend.com/docs/send-with-smtp),
  [portas SMTP do SendGrid](https://www.twilio.com/docs/sendgrid/for-developers/sending-email/integrating-with-the-smtp-api).

Para testar com Resend sem domínio próprio, use
`SMTP_FROM=CodeClass <onboarding@resend.dev>` e cadastre-se com o e-mail da
conta do Resend. Para enviar aos usuários, configure um remetente no seu
[domínio verificado no Resend](https://resend.com/docs/dashboard/domains/introduction).

## 3. Cloudflare Pages

Conecte o repositório via Git, selecione a mesma branch e use estes valores.
[Configuração de build](https://developers.cloudflare.com/pages/configuration/build-configuration/).

| Campo                | Valor                                                               |
| -------------------- | ------------------------------------------------------------------- |
| Diretório raiz       | Raiz do repositório                                                 |
| Comando de build     | `npx --yes npm@10.9.8 ci --include=dev && npm run build:pages`      |
| Diretório de saída   | `apps/web/dist`                                                     |
| Variáveis de build   | `NODE_VERSION=22.23.0`, `SKIP_DEPENDENCY_INSTALL=true`              |
| Variável de produção | `RENDER_API_ORIGIN=https://<serviço>.onrender.com`, sem barra final |
| Segredo de produção  | `PAGES_PROXY_SECRET`, igual ao Render                               |

A função do Pages encaminha `/api/*` mantendo a sessão na origem do site. Em
**Settings → Runtime**, use uma data de compatibilidade atual. Se usar domínio
próprio, configure a mesma origem em `FRONTEND_ORIGIN` e acesse o site por ela.
[Roteamento de Pages Functions](https://developers.cloudflare.com/pages/functions/routing/).

## Verificação

Abra `/api/health/ready` no domínio do Pages, recarregue uma rota interna e
confirme cadastro, entrega do e-mail, login e permanência da sessão. O Render
Free pode levar cerca de um minuto para responder após inatividade. Se habilitar
Stripe sandbox, registre o webhook no domínio do Pages em `/api/billing/webhook`.
[Comportamento do Render Free](https://render.com/docs/free).

A correção de código depende de um worker separado com acesso privado a um
Judge0 avaliado conforme o [guia de operação](README.md). Sem essa infraestrutura,
submissões em C ficam sem correção.
