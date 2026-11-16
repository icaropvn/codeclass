import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GoJudgeLabClient } from '../src/modules/execution/infrastructure/go-judge-lab-client';

test(
  'executor real do laboratório compila, executa e compara bytes',
  { timeout: 180_000 },
  async () => {
    assert.equal(process.env.GOJUDGE_URL, 'http://127.0.0.1:15050');
    assert.ok(process.env.GOJUDGE_AUTH_TOKEN);
    const executor = new GoJudgeLabClient(
      process.env.GOJUDGE_URL,
      process.env.GOJUDGE_AUTH_TOKEN,
    );
    await executor.verifyConfiguration();
    const correct =
      '#include <stdio.h>\nint main(void){int n;if(scanf("%d",&n)!=1)return 1;printf("%d\\n",n*2);return 0;}';
    assert.equal(
      await executor.executeCase({
        sourceCode: correct,
        stdin: '4\n',
        expectedOutput: '8\n',
      }),
      'accepted',
    );
    assert.equal(
      await executor.executeCase({
        sourceCode: correct,
        stdin: '4\n',
        expectedOutput: '8',
      }),
      'wrong_answer',
    );
    assert.equal(
      await executor.executeCase({
        sourceCode: 'int main(void){isto não compila;}',
        stdin: '',
        expectedOutput: '',
      }),
      'compilation_error',
    );
    assert.equal(
      await executor.executeCase({
        sourceCode: 'int main(void){for(;;){} return 0;}',
        stdin: '',
        expectedOutput: '',
      }),
      'time_limit',
    );
    assert.equal(
      await executor.executeCase({
        sourceCode: 'int main(void){return 1;}',
        stdin: '',
        expectedOutput: '',
      }),
      'runtime_error',
    );
    assert.equal(
      await executor.executeCase({
        sourceCode:
          '#include <stdio.h>\nint main(void){putchar(255);return 0;}',
        stdin: '',
        expectedOutput: '\ufffd',
      }),
      'wrong_answer',
    );
    const file =
      '#include <stdio.h>\nint main(void){int x;FILE*f=tmpfile();if(!f)return 1;fputs("42",f);rewind(f);if(fscanf(f,"%d",&x)!=1)return 2;fclose(f);printf("%d\\n",x);return 0;}';
    assert.equal(
      await executor.executeCase({
        sourceCode: file,
        stdin: '',
        expectedOutput: '42\n',
      }),
      'accepted',
    );
  },
);
