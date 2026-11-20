import {
  ExecutionConfigurationError,
  ExecutionRequestError,
  type ExecutionStatus,
} from './judge0-client';

type RunResult = { status: string; fileIds?: Record<string, string> };
const maxOutput = 512 * 1024;

// Experimental adapter for the isolated local laboratory. It is not approved
// for production: the executor's host, network, image and limits need review.
export class GoJudgeLabClient {
  private readonly base: string;

  constructor(
    url: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('Endereço local do executor inválido.');
    }
    if (
      parsed.protocol !== 'http:' ||
      !['127.0.0.1', '[::1]'].includes(parsed.hostname) ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash ||
      !/^[a-f0-9]{64}$/.test(token)
    )
      throw new Error('Configuração local do executor inválida.');
    this.base = parsed.origin;
  }

  private async bytes(
    path: string,
    options: {
      body?: object;
      method?: 'DELETE';
      timeout?: number;
      limit?: number;
    } = {},
  ): Promise<Buffer> {
    const response = await this.fetchImpl(this.base + path, {
      method: options.method ?? (options.body ? 'POST' : 'GET'),
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeout ?? 10_000),
    });
    if (!response.ok) throw new Error('Executor indisponível.');
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > (options.limit ?? 2 * 1024 * 1024))
          throw new Error('Resposta do executor excede o limite.');
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel();
    }
    return Buffer.concat(chunks);
  }

  async verifyConfiguration(): Promise<void> {
    try {
      for (const [path, method] of [
        ['/run', 'POST'],
        ['/file', 'GET'],
      ] as const) {
        const response = await this.fetchImpl(this.base + path, {
          method,
          ...(method === 'POST'
            ? { headers: { 'Content-Type': 'application/json' }, body: '{}' }
            : {}),
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
        await response.body?.cancel();
        if (response.status !== 401) throw new ExecutionConfigurationError();
      }
      const authenticated = await this.fetchImpl(`${this.base}/file`, {
        headers: { Authorization: `Bearer ${this.token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      await authenticated.body?.cancel();
      if (authenticated.status !== 200) throw new ExecutionConfigurationError();
      const value = JSON.parse(
        (await this.bytes('/config')).toString('utf8'),
      ) as {
        runnerConfig?: {
          cgroupType?: unknown;
          seccomp?: unknown;
          memorySwapLimitEnabled?: unknown;
          cgroupControllers?: unknown;
        };
      };
      const config = value?.runnerConfig;
      const controllers = config?.cgroupControllers;
      if (
        !config ||
        ![1, 2].includes(config.cgroupType as number) ||
        config.seccomp !== true ||
        config.memorySwapLimitEnabled !== true ||
        !Array.isArray(controllers) ||
        !['cpu', 'memory', 'pids'].every((item) =>
          controllers.includes(item),
        ) ||
        (config.cgroupType === 1 && !controllers.includes('cpuacct'))
      )
        throw new ExecutionConfigurationError();
    } catch (error) {
      if (error instanceof ExecutionConfigurationError) throw error;
      throw new ExecutionRequestError('unavailable');
    }
  }

  private async run(body: object, timeout: number): Promise<RunResult> {
    const value: unknown = JSON.parse(
      (await this.bytes('/run', { body, timeout })).toString('utf8'),
    );
    if (
      !Array.isArray(value) ||
      value.length !== 1 ||
      !value[0] ||
      typeof value[0] !== 'object' ||
      typeof value[0].status !== 'string'
    )
      throw new Error('Resposta de execução inválida.');
    return value[0] as RunResult;
  }

  private fileId(result: RunResult, name: string): string | undefined {
    const id = result.fileIds?.[name];
    if (id === undefined) return undefined;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9]{1,128}$/.test(id))
      throw new Error('Identificador de arquivo inválido.');
    return id;
  }

  private async removeFile(id: string | undefined): Promise<void> {
    if (!id) return;
    try {
      await this.bytes(`/file/${id}`, { method: 'DELETE', timeout: 3_000 });
    } catch {
      // The laboratory executor also expires cached files after a short TTL.
    }
  }

  async executeCase(
    input: { sourceCode: string; stdin: string; expectedOutput: string },
    captureOutput?: (output: Buffer) => void,
  ): Promise<ExecutionStatus> {
    let binary: string | undefined;
    let stdout: string | undefined;
    try {
      const common = {
        env: ['PATH=/usr/bin:/bin', 'LANG=C.UTF-8'],
        files: [
          { content: '' },
          { name: 'stdout', max: maxOutput },
          { name: 'stderr', max: maxOutput },
        ],
        stackLimit: 64_000_000,
        procLimit: 20,
      };
      const compilation = await this.run(
        {
          cmd: [
            {
              ...common,
              args: [
                '/usr/bin/gcc',
                '-std=c17',
                '-O2',
                'main.c',
                '-o',
                'programa',
              ],
              cpuLimit: 10_000_000_000,
              clockLimit: 30_000_000_000,
              memoryLimit: 512_000_000,
              copyIn: { 'main.c': { content: input.sourceCode } },
              copyOutCached: ['programa?'],
            },
          ],
        },
        40_000,
      );
      binary = this.fileId(compilation, 'programa');
      if (compilation.status === 'Nonzero Exit Status')
        return 'compilation_error';
      if (compilation.status !== 'Accepted' || !binary) return 'executor_error';

      const result = await this.run(
        {
          cmd: [
            {
              ...common,
              args: ['./programa'],
              files: [{ content: input.stdin }, ...common.files.slice(1)],
              cpuLimit: 2_000_000_000,
              clockLimit: 6_000_000_000,
              memoryLimit: 128_000_000,
              copyIn: { programa: { fileId: binary } },
              copyOutCached: ['stdout'],
            },
          ],
        },
        12_000,
      );
      stdout = this.fileId(result, 'stdout');
      if (result.status === 'Time Limit Exceeded') return 'time_limit';
      if (
        [
          'Memory Limit Exceeded',
          'Output Limit Exceeded',
          'Nonzero Exit Status',
          'Signalled',
          'Dangerous Syscall',
        ].includes(result.status)
      )
        return 'runtime_error';
      if (result.status !== 'Accepted' || !stdout) return 'executor_error';
      const actual = await this.bytes(`/file/${stdout}`, { limit: maxOutput });
      if (actual.equals(Buffer.from(input.expectedOutput, 'utf8')))
        return 'accepted';
      captureOutput?.(actual);
      return 'wrong_answer';
    } catch {
      // The request may have reached the executor; do not resubmit automatically.
      throw new ExecutionRequestError('unknown');
    } finally {
      await this.removeFile(stdout);
      await this.removeFile(binary);
    }
  }
}

export function configuredGoJudgeLabClient(
  env: NodeJS.ProcessEnv = process.env,
) {
  if (env.NODE_ENV === 'production')
    throw new Error('O executor experimental não está aprovado para produção.');
  return new GoJudgeLabClient(
    env.GOJUDGE_URL ?? '',
    env.GOJUDGE_AUTH_TOKEN ?? '',
  );
}
