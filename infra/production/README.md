# Operação do backend

Esta configuração prepara um piloto de instância única. Ela não comprova segurança do executor nem prontidão operacional. Nenhuma cobrança real é habilitada.

## Topologia e configuração

Use um servidor Linux para API, worker, PostgreSQL e proxy HTTPS. Judge0 deve ficar em outra máquina virtual, sem diretórios, credenciais ou banco da aplicação. Sua API aceita somente o worker por rede privada e TLS; a máquina do executor não inicia conexões para a rede da aplicação ou para a Internet. Regras de firewall precisam contemplar também IPv6 e tráfego encaminhado pelo Docker. Contêineres privilegiados do Judge0 ficam confinados a essa VM dedicada.

Construa a imagem com `docker build -f infra/production/Dockerfile -t codeclass:<commit> .` e a imagem de manutenção com `docker build --target maintenance -f infra/production/Dockerfile -t codeclass-maintenance:<commit> .`. Publique em um registro privado e use digests imutáveis em `APP_IMAGE` e `MAINTENANCE_IMAGE` do mesmo commit. A imagem da API contém somente dependências de produção; Prisma CLI e seed ficam na imagem de manutenção.

Crie arquivos de configuração fora do checkout, com permissão 600. O arquivo de interpolação do Compose contém `APP_IMAGE`, `MAINTENANCE_IMAGE`, `APP_ENV_FILE`, `POSTGRES_ENV_FILE` e `API_DOMAIN`. O arquivo PostgreSQL contém `POSTGRES_USER`, `POSTGRES_DB` e uma senha própria; o arquivo da aplicação contém `DATABASE_URL` apontando para `postgres:5432`, `FRONTEND_ORIGIN` HTTPS, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASSWORD` e opcionalmente `SMTP_SECURE=true` para TLS implícito. Não exponha a porta do banco.

Mantenha uma instância da API: os limitadores de autenticação e envio são locais ao processo. Escalar a API exige antes compartilhar esses limites. Em produção a API confia em exatamente um salto de proxy para identificar o IP. Mantenha o acesso externo restrito ao Caddy, que define os cabeçalhos encaminhados; não exponha diretamente a API nem permita proxies adicionais sem revisar essa configuração.

Configure `BILLING_MODE=stripe-sandbox` e as quatro variáveis Stripe do `.env.example`. Somente chaves `sk_test_` são aceitas. Para encaminhamento local, execute `stripe listen --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.paused,customer.subscription.resumed,invoice.paid,invoice.payment_failed --forward-to http://127.0.0.1:3000/api/billing/webhook`. A CLI atual exige `--events` ou seleção explícita de snapshots; copie o segredo dessa sessão para `STRIPE_WEBHOOK_SECRET`. Registre `/api/billing/webhook` no Workbench para eventos `customer.subscription.*` e `invoice.*`. Use a versão Stripe `2026-10-28.endive`. A URL de Checkout é retornada pela API; o retorno do navegador não concede acesso. Contrate somente preços de teste. Acesso pago exige assinatura `active` e período vigente; cancelamento preserva acesso até o término, falha de renovação retira acesso quando o estado deixa de ser ativo. O histórico e o acesso de alunos já vinculados são preservados.

O worker exige `EXECUTOR_MODE=validated-private`, `JUDGE0_URL` e `JUDGE0_PRIVATE_ORIGIN` iguais à origem HTTPS privada, `JUDGE0_AUTH_TOKEN`, `EXECUTOR_REVIEW_ID`, `EXECUTOR_REVIEW_EXPIRES_AT` e `EXECUTOR_APPROVED_IMAGE=sha256:...`. A origem aceita domínio `.internal` ou IPv4 privado. Use certificado confiável, configurando `NODE_EXTRA_CA_CERTS` se houver CA privada. Os metadados são um bloqueio operacional, não prova técnica de isolamento. Registre a avaliação da imagem exata, kernel, configuração, firewall e limites antes de preenchê-los. Refaça a avaliação quando esses elementos mudarem; não use variáveis para contornar uma avaliação ausente.

Antes da contratação, `npm run test:production` verifica as duas imagens com banco vazio e remove somente os recursos temporários criados pelo teste. O CI executa essa mesma verificação.

## Instalação e atualização

Nos comandos abaixo, substitua `/secure/compose.env` pelo arquivo de interpolação.

1. Execute `docker compose --env-file /secure/compose.env -f infra/production/compose.yaml up -d postgres`.
2. Execute `docker compose --env-file /secure/compose.env -f infra/production/compose.yaml run --rm migrate`.
3. Execute `docker compose --env-file /secure/compose.env -f infra/production/compose.yaml run --rm seed` para criar o catálogo inicial. Conceda administração pelo procedimento do servidor; não há promoção pelo cadastro.
4. Execute `docker compose --env-file /secure/compose.env -f infra/production/compose.yaml up -d api worker proxy`.
5. Verifique `/api/health/live`, `/api/health/ready`, autenticação, e-mail e correção real.

Antes de atualizar: gere backup, restaure-o em ambiente isolado e confira as migrations da nova imagem. Pare a API e o worker durante migrations incompatíveis. Aplique migration, atualize `APP_IMAGE` e recrie serviços. Preserve a imagem anterior. Rollback de código só é permitido se o schema continuar compatível; rollback de dados exige restauração validada e janela de manutenção, com a perda de dados desde o backup explicitada. Migrations aplicadas nunca são reescritas.

## Backup e monitoramento

Instale restic no servidor, configure um repositório externo criptografado e execute `restic init` uma vez. Configure `BACKUP_REPOSITORY`, `RESTIC_PASSWORD_FILE` e `COMPOSE_ENV_FILE`, além das credenciais do armazenamento, fora do checkout. Agende `infra/production/backup.sh` diariamente; retenção: sete diários, quatro semanais e três mensais. A senha e o acesso ao repositório devem ser recuperáveis fora do servidor.

Restauração: `restic dump latest codeclass.dump > /secure/restore.dump`; confira com `pg_restore --list`. Restaure primeiro em um banco vazio separado, usando `pg_restore --exit-on-error --no-owner --dbname <destino> /secure/restore.dump`. Valide contagens, login fictício, tentativas e recompensas antes de qualquer troca. Não teste restauração sobre o banco em uso. O teste automatizado local continua disponível em `scripts/test-backup.mjs`.

Execute o serviço `monitor` a cada minuto via agendador externo e alerte em saída diferente de zero. Ele detecta ausência de heartbeat por dois minutos, tentativa pendente há mais de dez minutos e falhas do executor registradas nos últimos 15 minutos, inclusive em tentativas mais antigas. `/api/operations/status` fornece detalhes somente a administradores. Logs JSON não incluem corpos, cookies, código, gabaritos ou credenciais. Envie logs e alertas para armazenamento fora da aplicação; dimensione retenção e destinatários na contratação.

## Aceite antes de abrir acesso

- Validar isolamento em laboratório descartável: rede externa/host/metadata, arquivos entre submissões, limites de CPU, memória, processos, disco e saída; verificar vulnerabilidades e limites agregados da VM. Não executar testes de fuga no computador da aplicação.
- Validar `tmpfile()` e os dois exercícios de arquivos no executor aprovado antes da publicação.
- Executar `npm run check`, integração e os fluxos de navegador existentes; repetir correção com Judge0 real.
- Com Stripe CLI instalada, API compilada e banco de teste atualizado, executar `npm run test:stripe:integration`. Esse teste usa um servidor temporário e banco `_test`, valida Checkout via API, concessão de acesso, renovação com relógio Stripe, cancelamento e falha de pagamento com cartões fictícios; recebe webhooks reais e repete eventos antigos para conferir idempotência. Remove suas contas e simulações ao terminar e nunca aceita chaves live. Os testes locais normais desativam billing remoto; somente este comando usa o sandbox real. O formulário Checkout hospedado no navegador permanece como aceite da etapa de interface.
- Verificar instalação limpa, atualização, rollback compatível e restauração em infraestrutura contratada. Definir orçamento, capacidade, latência e metas de recuperação com o responsável antes de contratar. Sem essas evidências, a produção permanece pendente.
