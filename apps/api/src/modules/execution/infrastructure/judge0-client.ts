export type ExecutionStatus =
  | 'queued'
  | 'running'
  | 'accepted'
  | 'wrong_answer'
  | 'time_limit'
  | 'compilation_error'
  | 'runtime_error'
  | 'executor_error';

// An interrupted submission may already have reached the executor. Never retry it
// automatically: doing so could enqueue the same work twice.
export class ExecutionRequestError extends Error {
  constructor(readonly outcome: 'unknown' | 'unavailable') {
    super(
      outcome === 'unknown'
        ? 'Não foi possível confirmar o envio ao executor.'
        : 'Não foi possível consultar o executor.',
    );
  }
}

export class Judge0Client {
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
    ) {
      throw new Error('Configuração local do executor inválida.');
    }
    this.base = parsed.origin;
  }

  private async request(path: string, body?: object): Promise<unknown> {
    const outcome = body ? 'unknown' : 'unavailable';
    try {
      const response = await this.fetchImpl(this.base + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          'X-Auth-Token': this.token,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error();
      return await response.json();
    } catch {
      throw new ExecutionRequestError(outcome);
    }
  }

  async submit(input: {
    languageId: number;
    sourceCode: string;
    stdin: string;
    expectedOutput: string;
  }): Promise<string> {
    if (!Number.isSafeInteger(input.languageId) || input.languageId < 1)
      throw new Error('Linguagem do executor inválida.');
    const base64 = (value: string) =>
      Buffer.from(value, 'utf8').toString('base64');
    const result = await this.request(
      '/submissions?base64_encoded=true&wait=false',
      {
        language_id: input.languageId,
        source_code: base64(input.sourceCode),
        stdin: base64(input.stdin),
        expected_output: base64(input.expectedOutput),
        cpu_time_limit: 2,
        wall_time_limit: 6,
        memory_limit: 128000,
        max_processes_and_or_threads: 20,
        max_file_size: 512,
        enable_network: false,
      },
    );
    if (
      !result ||
      typeof result !== 'object' ||
      !('token' in result) ||
      typeof result.token !== 'string' ||
      !/^[a-zA-Z0-9-]{1,128}$/.test(result.token)
    )
      throw new ExecutionRequestError('unknown');
    return result.token;
  }

  async status(id: string): Promise<ExecutionStatus> {
    if (!/^[a-zA-Z0-9-]{1,128}$/.test(id))
      throw new Error('Identificador do executor inválido.');
    const result = await this.request(`/submissions/${id}?base64_encoded=true`);
    if (
      !result ||
      typeof result !== 'object' ||
      !('status' in result) ||
      !result.status ||
      typeof result.status !== 'object' ||
      !('id' in result.status) ||
      !Number.isInteger(result.status.id)
    )
      throw new ExecutionRequestError('unavailable');
    switch (result.status.id) {
      case 1:
        return 'queued';
      case 2:
        return 'running';
      case 3:
        return 'accepted';
      case 4:
        return 'wrong_answer';
      case 5:
        return 'time_limit';
      case 6:
        return 'compilation_error';
      case 7:
      case 8:
      case 9:
      case 10:
      case 11:
      case 12:
        return 'runtime_error';
      default:
        return 'executor_error';
    }
  }
}
