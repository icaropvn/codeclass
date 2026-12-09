# Aceite do executor para o piloto

O aceite vale para uma implantação específica. Use uma VM Linux dedicada com a [topologia de produção](README.md#topologia-e-configuração) e mantenha o acesso de alunos fechado durante a avaliação. Use um laboratório descartável equivalente para ensaios que possam interromper o serviço. Confirme a configuração efetiva e os controles de acesso na implantação destinada ao piloto antes da abertura.

## Seleção do ambiente

Identifique o responsável por atualizações e incidentes. Para cada candidato, confira a origem e a manutenção do executor, da imagem base, do compilador e do kernel. Registre como reconstruir a imagem e aplicar correções. Examine o inventário de componentes e os achados de segurança da imagem exata. Documente a decisão para cada achado aplicável antes de aprovar a versão. A integração de produção usa Judge0. Uma mudança de executor exige revalidar o contrato de correção e a integração com o worker.

Antes de medir sob carga, registre o volume esperado, o pico de concorrência, a duração do ensaio e os limites aceitáveis de latência, fila e uso de recursos. Use esses valores para decidir se a máquina e os controles suportam o piloto.

## Evidências de aceite

Use apenas contas, dados e credenciais fictícios nos ensaios. Registre o esperado, o observado e a referência da evidência para cada controle.

| Controle                         | Evidência requerida                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identidade da implantação        | Impressão digital ou versão efetiva do sistema, kernel e compilador, arquitetura e digests das imagens em execução. Anexe referências às revisões das configurações do executor, da rede e dos limites.                                                                                                                 |
| Acesso ao executor               | Conexão bem-sucedida a partir do worker autorizado, com origem HTTPS privada, certificado confiável e autenticação. Registre a negação a uma origem de teste sem permissão e a rejeição de uma requisição sem credencial.                                                                                               |
| Segregação de rede e credenciais | Revise as regras efetivas de entrada e saída, inclusive IPv6 e encaminhamento pelo runtime. Confira evidências das restrições de acesso à aplicação, ao banco, à Internet, ao host e ao serviço de metadados. Revise montagens, variáveis de ambiente e credenciais fornecidas aos serviços sem registrar seus valores. |
| Separação entre execuções        | Confira a política de diretórios temporários e limpeza. Use marcadores fictícios para verificar que uma execução posterior recebe um diretório independente e que os arquivos temporários são removidos.                                                                                                                |
| Limites por execução             | Registre os limites efetivos de CPU, tempo de parede, memória, processos, disco e saída. Verifique o encerramento controlado ao atingir cada limite e a capacidade de aceitar uma execução normal em seguida.                                                                                                           |
| Capacidade agregada              | Registre concorrência, CPU, memória, disco, profundidade e idade da fila e latência até o resultado durante carga sintética limitada e representativa. Compare com os limites definidos e verifique se a fila volta ao nível esperado após o pico.                                                                      |
| Correção e recuperação           | Exercite compilação em C, comparação de saída, `tmpfile()` e os dois exercícios de arquivos com o executor real. Verifique que a indisponibilidade antes do envio permite retomada e que a perda de resultado após o envio não causa reenvio automático.                                                                |

## Registro e liberação

Guarde o relatório e as evidências em armazenamento operacional de acesso restrito. Inclua identificador do registro, responsável pela revisão, data, vencimento, ambiente, origem privada e inventário da implantação. Registre o resultado de cada controle, achados aplicáveis e a decisão de liberação. Mantenha segredos, código de alunos e casos privados fora do relatório.

Somente após o aceite, configure `EXECUTOR_REVIEW_ID`, `EXECUTOR_REVIEW_EXPIRES_AT` e `EXECUTOR_APPROVED_IMAGE` com os valores do registro e confirme que o digest corresponde à imagem em execução. O worker verifica a presença e o formato desses dados e a vigência da revisão. A correspondência entre a imagem implantada e o digest registrado é uma verificação operacional.

Se um controle falhar, a revisão vencer ou a imagem, o kernel, a configuração, o firewall ou os limites mudarem, mantenha ou suspenda os envios externos até reavaliar a implantação. Em caso de suspeita de quebra do isolamento, interrompa o worker, isole a VM e preserve a fila e as evidências para investigação. Retome os envios após registrar o aceite da implantação corrigida.
