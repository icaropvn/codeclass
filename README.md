# CodeClass

Plataforma web para aprendizagem de programação em C. O projeto reúne trilhas,
atividades, progresso e turmas em um monorepositório com React, NestJS e PostgreSQL.
A interface atual é voltada à validação das funcionalidades.

Para configurar a hospedagem e publicar atualizações da `main`, siga o
[guia de deploy](infra/production/managed-deploy.md).

## Pré-requisitos

- Node.js 22.23.0 e npm 10.9.8. A versão do Node também está em `.nvmrc`.
- Docker com Docker Compose, instalado e em execução.
- Uma cópia deste repositório e acesso à internet para instalar as dependências e
  baixar as imagens dos serviços na primeira execução.

## Iniciar para testes manuais

Na pasta do projeto, execute:

```sh
npm ci
npm run setup
npm run dev
```

O `setup` cria `.env` a partir de `.env.example` se ele ainda não existir, inicia
PostgreSQL e Mailpit, gera os tipos necessários, aplica as migrations e prepara o
catálogo inicial. Ele não substitui o `.env` existente. Mantenha o último comando
em execução enquanto usa a aplicação. Após a inicialização, o endereço da aplicação
aparece novamente em destaque no terminal, abaixo dos logs.

- Aplicação: <http://127.0.0.1:5173>
- Documentação da API: <http://127.0.0.1:3000/api/docs>
- Caixa de e-mails de teste: <http://127.0.0.1:8025>

Para experimentar, crie uma conta na aplicação, abra o e-mail de confirmação no
Mailpit e siga o link. Depois entre, carregue uma trilha e abra uma atividade.
Convites e mensagens de recuperação também chegam ao Mailpit.

### Perfis de demonstração

Após o setup, execute `npm run dev:demo` e abra <http://localhost:5175/conta>. Use os botões em
**Perfis de teste** para experimentar as permissões sem digitar senha. O perfil
com e-mail pendente segue a confirmação normal pelo Mailpit.

A demonstração usa o Docker local, o banco separado `codeclass_demo` e planos sem
cobrança. Pode rodar junto da aplicação em `http://127.0.0.1:5173`. Na demonstração,
turmas, progresso, desafio e prova de exemplo são criados com o catálogo inicial.
O login rápido é servido pelo Vite apenas com `dev:demo`.

### Acesso ao catálogo durante testes

Com `BILLING_MODE=disabled`, o plano Entusiasta oferece uma prévia das quatro
primeiras atividades publicadas de cada trilha, além de atividades atribuídas
por turmas. Missões diárias e Desempenho ficam disponíveis. Listas de desafios,
medalhas e Provas de Fogo exigem Estudante ou Acadêmico. Para testar o catálogo completo,
entre na conta, abra **Planos**, escolha **Estudante** em “Plano de aprendizagem
de teste” e clique em **Selecionar plano de teste**. Para testar a gestão de
turmas, escolha **Acadêmico**. Esses planos locais não fazem cobranças.

Se a instância principal estiver usando Stripe sandbox e você quiser manter essa
configuração, inicie uma instância separada sem cobrança. Primeiro execute
`npm run build -w @codeclass/api`; depois, em dois terminais separados:

```sh
API_PORT=3101 FRONTEND_ORIGIN=http://127.0.0.1:5175 BILLING_MODE=disabled node --env-file-if-exists=.env apps/api/dist/main.js
```

```sh
API_PORT=3101 WEB_PORT=5175 npm run dev -w @codeclass/web
```

Acesse <http://127.0.0.1:5175> e selecione o plano de teste nessa instância. Ela
usa o mesmo banco de desenvolvimento configurado no `.env`: tentativas e progresso
realizados ali são salvos nesse banco. A instância principal mantém a configuração
Stripe; a correção de código continua exigindo o processador e o executor descritos
abaixo.

### Correção de exercícios em C

O setup acima permite navegar no catálogo, salvar rascunhos e usar os demais
fluxos disponíveis, mas **não instala nem inicia um executor Judge0**. Sem um
executor configurado e o processador de correções em execução, os envios de código
não recebem resultado. Os testes de navegador descritos abaixo usam um executor
simulado e não exigem Judge0.

Para testar correção real é necessário preparar separadamente uma instância local
autenticada do Judge0 com os limites exigidos pelo cliente. Configure `JUDGE0_URL`
e `JUDGE0_AUTH_TOKEN` no ambiente local ou no `.env` e inicie, em outro terminal:

```sh
npm run worker:local
```

O processador é exclusivo de validação local. Uma instância funcional não comprova
isolamento suficiente para executar código de outras pessoas; a avaliação de
segurança do executor ainda está pendente.

Há também um cliente experimental para o go-judge, ativado localmente com
`EXECUTOR_PROVIDER=gojudge-lab`, `GOJUDGE_URL` e `GOJUDGE_AUTH_TOKEN`. Ele exige
uma instância isolada e autenticada; seu uso em produção está bloqueado. Se o
processador for interrompido durante uma execução, o resultado será incerto e
o aluno poderá criar outra tentativa.

## Administração de conteúdo

Somente contas autorizadas podem criar e editar atividades oficiais. Um operador
com acesso ao servidor pode conceder a autorização a uma conta já cadastrada e
com e-mail confirmado, ou revogá-la:

```sh
npm run content:admin -- grant pessoa@example.com
npm run content:admin -- revoke pessoa@example.com
```

O comando usa o banco configurado em `DATABASE_URL`; confirme a configuração do
ambiente antes de executá-lo. A API administrativa preserva versões e mantém os
casos de correção no servidor. Novas atividades começam como rascunho; a publicação
continua sujeita à revisão pedagógica.

Para configurar ou substituir os casos privados de uma atividade de código no
ambiente local, mantenha a API em execução e prepare um arquivo JSON privado com
uma lista de objetos contendo apenas `stdin` e `expectedOutput`. Por exemplo, com
dados fictícios:

```json
[{ "stdin": "2\n", "expectedOutput": "4\n" }]
```

Guarde esse arquivo fora dos diretórios versionados, por exemplo em `.local/`.
Usando o identificador apresentado na edição da atividade, execute:

```sh
npm run content:cases -- pessoa@example.com ID_DA_ATIVIDADE .local/casos.json
```

O comando solicita a senha no terminal, autentica uma conta administradora e cria
uma nova versão relevante com os casos informados. Ele é restrito ao ambiente local
de desenvolvimento e não exibe os casos nem a senha. O arquivo substitui todos os
casos ativos; mantenha nele todos os casos aprovados para a nova versão. Em caso de
conflito, consulte a atividade novamente antes de repetir a operação.

## Testes automatizados

Depois do setup, inicie o banco separado de teste:

```sh
npm run db:test:up
```

Execute as verificações e os testes de integração:

```sh
npm run check
npm run test:integration
```

Para os testes de navegador, instale o Chromium do Playwright uma vez e execute:

```sh
npx playwright install chromium
npm run test:e2e
```

Os testes de integração e navegador usam `TEST_DATABASE_URL`, configurada no
`.env`, e exigem um banco distinto com nome terminado em `_test`. O banco de teste
do Docker é temporário; os dados nele são descartados quando o contêiner para.
Os testes de navegador iniciam seus próprios servidores nas portas 3100 e 5174.

Com uma VM de laboratório isolada, go-judge configurado e túnel local na porta
15050, `npm run test:gojudge:integration` verifica o cliente real e
`npm run test:e2e:gojudge` exercita o fluxo no navegador. Os comandos leem as
credenciais temporárias de `.local/codeclass/gojudge-lab/client.env`; a VM e o
túnel devem ser preparados separadamente e os testes não aprovam o isolamento.

## Encerrar

Pressione `Ctrl+C` no terminal de `npm run dev` e, se estiver em uso, no terminal
do processador. Para parar os serviços locais sem remover o volume do banco de
desenvolvimento:

```sh
docker compose -f infra/compose.yaml --profile test stop
```

## Organização

- `apps/web`: aplicação React e cliente da API.
- `apps/api`: API NestJS, modelo Prisma, migrations e processador de correções.
- `infra`: configuração dos serviços locais.
- `tests/e2e`: testes de navegador com Playwright.
- `scripts`: preparação e execução das verificações locais.
