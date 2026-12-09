# Operação do CodeClass

Esta configuração prepara um piloto de instância única. Ela não comprova segurança do executor nem prontidão operacional. Nenhuma cobrança real é habilitada.

## Topologia e configuração

Use um servidor Linux para API, worker, PostgreSQL e Caddy. O Caddy serve o frontend React e encaminha `/api` no mesmo domínio HTTPS. Rotas como `/conta` e `/trilhas/...` também abrem por endereço direto. Judge0 deve ficar em outra máquina virtual, sem diretórios, credenciais ou banco da aplicação. Sua API aceita somente o worker por rede privada e TLS; a máquina do executor não inicia conexões para a rede da aplicação ou para a Internet. Regras de firewall precisam contemplar também IPv6 e tráfego encaminhado pelo Docker. Contêineres privilegiados do Judge0 ficam confinados a essa VM dedicada.

Construa a imagem com `docker build -f infra/production/Dockerfile -t codeclass:<commit> .`, a imagem de manutenção com `docker build --target maintenance -f infra/production/Dockerfile -t codeclass-maintenance:<commit> .` e o proxy com `docker build --target proxy -f infra/production/Dockerfile -t codeclass-proxy:<commit> .`. Publique em um registro privado e use digests imutáveis em `APP_IMAGE`, `MAINTENANCE_IMAGE` e `PROXY_IMAGE` do mesmo commit. O build React viaja na imagem do proxy. A imagem da API contém somente dependências de produção; Prisma CLI e seed ficam na imagem de manutenção.

Crie os arquivos de configuração fora do checkout, com permissão 600. O arquivo de interpolação do Compose contém `APP_IMAGE`, `MAINTENANCE_IMAGE`, `PROXY_IMAGE`, `API_DOMAIN` e os caminhos absolutos abaixo. Cada `DATABASE_URL` aponta para `postgres:5432`, com a credencial do papel correspondente.

| Arquivo                | Configuração                                                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_ENV_FILE`    | `POSTGRES_USER`, `POSTGRES_DB` e a senha de inicialização do PostgreSQL.                                                                                                                                                                    |
| `API_ENV_FILE`         | `DATABASE_URL` de `codeclass_api`, `FRONTEND_ORIGIN=https://<API_DOMAIN>`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE=true` para TLS implícito quando usado e as variáveis Stripe quando habilitado. |
| `WORKER_ENV_FILE`      | `DATABASE_URL` de `codeclass_worker` e as variáveis de acesso e avaliação do executor.                                                                                                                                                      |
| `MAINTENANCE_ENV_FILE` | `DATABASE_URL` do proprietário dos objetos de aplicação, para migrações e seed.                                                                                                                                                             |
| `MONITOR_ENV_FILE`     | `DATABASE_URL` de `codeclass_monitor`, com leitura das métricas da correção.                                                                                                                                                                |

O Compose publica somente as portas do Caddy. Configure o DNS do domínio e permita tráfego de entrada nas portas 80 e 443 para os certificados públicos e o acesso HTTPS.

Mantenha uma instância da API. Os limitadores de autenticação e envio e a coordenação das operações Stripe por conta são locais ao processo. Compartilhe essa coordenação e os limites antes de usar mais de uma instância. Em produção a API confia em exatamente um salto de proxy para identificar o IP. Mantenha o acesso externo restrito ao Caddy, que define os cabeçalhos encaminhados; não exponha diretamente a API nem permita proxies adicionais sem revisar essa configuração.

Configure `BILLING_MODE=stripe-sandbox` e as quatro variáveis Stripe do `.env.example`. Somente chaves `sk_test_` são aceitas. Para encaminhamento local, execute `stripe listen --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.paused,customer.subscription.resumed,invoice.paid,invoice.payment_failed --forward-to http://127.0.0.1:3000/api/billing/webhook`. A CLI atual exige `--events` ou seleção explícita de snapshots; copie o segredo dessa sessão para `STRIPE_WEBHOOK_SECRET`. Registre `/api/billing/webhook` no Workbench para eventos `customer.subscription.*` e `invoice.*`. Use a versão Stripe `2026-10-28.endive`. A URL de Checkout é retornada pela API; o retorno do navegador não concede acesso. Contrate somente preços de teste. As operações Stripe da mesma conta são coordenadas antes de gravar o resultado. As transações do PostgreSQL cobrem apenas a persistência. Acesso pago exige assinatura `active` e período vigente; cancelamento preserva acesso até o término, falha de renovação retira acesso quando o estado deixa de ser ativo. O histórico e o acesso de alunos já vinculados são preservados.

O worker exige `EXECUTOR_MODE=validated-private`, `JUDGE0_URL` e `JUDGE0_PRIVATE_ORIGIN` iguais à origem HTTPS privada, `JUDGE0_AUTH_TOKEN`, `EXECUTOR_REVIEW_ID`, `EXECUTOR_REVIEW_EXPIRES_AT` e `EXECUTOR_APPROVED_IMAGE=sha256:...`. A origem aceita domínio `.internal` ou IPv4 privado. Use certificado confiável, configurando `NODE_EXTRA_CA_CERTS` se houver CA privada. Os metadados são um bloqueio operacional, não prova técnica de isolamento. Registre a avaliação da imagem exata, kernel, configuração, firewall e limites antes de preenchê-los. Refaça a avaliação quando esses elementos mudarem; não use variáveis para contornar uma avaliação ausente.

Execute `npm run test:production` com Docker e OpenSSL para verificar as três imagens com banco vazio, rotas diretas, TLS local, confirmação por SMTP com STARTTLS e autenticação no mesmo domínio. O CI executa a mesma verificação com dados descartáveis.

## Instalação e atualização

Nos comandos abaixo, substitua `/secure/compose.env` pelo arquivo de interpolação.

1. Execute `docker compose --env-file /secure/compose.env -f infra/production/compose.yaml up -d --wait postgres`.
2. No `psql`, conectado como administrador do PostgreSQL, crie os logins `codeclass_api`, `codeclass_worker` e `codeclass_monitor` com `CREATE ROLE <nome> LOGIN;`. Defina uma senha distinta para cada papel com `\password <nome>` e registre as URLs nos respectivos arquivos de ambiente.
3. Execute `docker compose --env-file /secure/compose.env -f infra/production/compose.yaml run --rm migrate` e, para uma instalação nova, execute também `run --rm seed` com os mesmos argumentos de Compose. Conceda administração pelo procedimento do servidor.
4. Aplique os privilégios no banco da aplicação. Use o administrador do PostgreSQL ou o proprietário de todas as tabelas criadas pela migração.

   ```sh
   docker compose --env-file /secure/compose.env -f infra/production/compose.yaml \
     exec -T postgres sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
     < infra/production/database-access.sql
   ```

5. Execute `docker compose --env-file /secure/compose.env -f infra/production/compose.yaml up -d api worker proxy`.
6. Verifique `/api/health/live`, `/api/health/ready`, as rotas diretas, autenticação, entrega de links pelo SMTP contratado e correção real.

Antes de atualizar: gere backup, restaure-o em ambiente isolado e confira as migrations da nova imagem. Pare a API e o worker durante migrations incompatíveis. Atualize os três digests no mesmo arquivo de interpolação. Aplique as migrações com a nova imagem de manutenção, reaplique `database-access.sql` e recrie os serviços. Atualize API e worker na mesma janela quando mudar a política de admissão. Antes de retornar a um worker sem suporte a provas aguardando vaga, pause novas submissões e deixe o worker atual admitir e concluir as provas pendentes. Preserve os digests anteriores. Rollback de código só é permitido se o schema continuar compatível; rollback de dados exige restauração validada e janela de manutenção, com a perda de dados desde o backup explicitada. Migrations aplicadas nunca são reescritas.

Para uma instalação que usava `APP_ENV_FILE`, mova a identidade que já possui as tabelas para o arquivo de manutenção, crie os papéis de runtime e reaplique as concessões acima. Depois que os novos ambientes estiverem ativos, revogue o acesso à configuração antiga e rotacione as credenciais que eram compartilhadas.

## Capacidade de correção

Configure os mesmos limites em `API_ENV_FILE` e `WORKER_ENV_FILE`. `GRADING_MAX_PENDING` tem padrão 50 e `GRADING_MAX_PENDING_PER_USER` tem padrão 2. São valores iniciais configuráveis. Dimensione-os com dados do piloto e capacidade medida no executor. Os limites contam tentativas admitidas, incluindo aquelas em execução ou aguardando recuperação. Se o limite for reduzido, a fila existente segue em processamento e novas admissões aguardam disponibilidade.

No exercício, uma recusa de capacidade preserva a tentativa registrada para repetição do mesmo envio. Na prova, o encerramento preserva as respostas e a correção fica pendente. O worker admite essas respostas conforme abre capacidade para a respectiva conta. Exercícios da mesma conta aguardam a admissão de sua prova. Se restar apenas uma vaga global, uma resposta de prova elegível tem prioridade.

## Backup e monitoramento

Instale restic no servidor, configure um repositório externo criptografado e execute `restic init` uma vez. Configure `BACKUP_REPOSITORY`, `RESTIC_PASSWORD_FILE` e `COMPOSE_ENV_FILE`, além das credenciais do armazenamento, fora do checkout. Agende `infra/production/backup.sh` diariamente; retenção: sete diários, quatro semanais e três mensais. A senha e o acesso ao repositório devem ser recuperáveis fora do servidor.

Restauração: `restic dump latest codeclass.dump > /secure/restore.dump`; confira com `pg_restore --list`. Restaure primeiro em um banco vazio separado, usando `pg_restore --exit-on-error --no-owner --no-privileges --dbname <destino> /secure/restore.dump`. Crie os papéis de runtime no destino e reaplique `database-access.sql`. Valide contagens, login fictício, tentativas e recompensas antes de qualquer troca. Não teste restauração sobre o banco em uso. O teste automatizado local continua disponível em `scripts/test-backup.mjs`.

Execute o serviço `monitor` a cada minuto via agendador externo e alerte em saída diferente de zero. Ele detecta ausência de heartbeat por dois minutos, tentativa pendente há mais de dez minutos e falhas do executor registradas nos últimos 15 minutos, inclusive em tentativas mais antigas. `/api/operations/status` fornece detalhes somente a administradores. O monitor também registra o total em fila e em execução, as respostas de prova aguardando vaga, a tentativa pendente mais antiga e os resultados dos últimos 15 minutos agrupados por estado, com a média de tempo do registro ao resultado. Para provas, o monitor registra a quantidade expirada, as tentativas que aguardam nova verificação e o prazo mais antigo. Uma prova aberta após mais de dez minutos do prazo gera alerta. Falhas individuais de encerramento geram log com o ID da tentativa e uma nova verificação após espera progressiva de um a quinze minutos. Logs JSON não incluem corpos, cookies, código, gabaritos ou credenciais. Envie logs e alertas para armazenamento fora da aplicação; dimensione retenção e destinatários na contratação.

## Aceite antes de abrir acesso

- Completar o [aceite do executor](executor-acceptance.md) no ambiente destinado ao piloto.
- Executar `npm run check`, integração e os fluxos de navegador existentes.
- Com Stripe CLI instalada, API compilada e banco de teste atualizado, executar `npm run test:stripe:integration`. Esse teste usa um servidor temporário e banco `_test`, valida Checkout via API, concessão de acesso, renovação com relógio Stripe, cancelamento e falha de pagamento com cartões fictícios; recebe webhooks reais e repete eventos antigos para conferir idempotência. Remove suas contas e simulações ao terminar e nunca aceita chaves live. Os testes locais normais desativam billing remoto; somente este comando usa o sandbox real. O formulário Checkout hospedado no navegador permanece como aceite da etapa de interface.
- Verificar instalação limpa, atualização, rollback compatível e restauração em infraestrutura contratada. Definir orçamento, capacidade, latência e metas de recuperação com o responsável antes de contratar. Sem essas evidências, a produção permanece pendente.
