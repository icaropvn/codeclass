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

export class ExecutionConfigurationError extends Error {
  constructor() {
    super('A configuração do executor não atende aos limites locais.');
  }
}

const disabledFeatures = [
  'allow_enable_network',
  'enable_network',
  'enable_compiler_options',
  'enable_command_line_arguments',
  'enable_callbacks',
  'enable_additional_files',
  'enable_batched_submissions',
  'enable_wait_result',
  'enable_per_process_and_thread_time_limit',
  'enable_per_process_and_thread_memory_limit',
  'allow_enable_per_process_and_thread_time_limit',
  'allow_enable_per_process_and_thread_memory_limit',
];

const maximumLimits: Record<string, number> = {
  max_cpu_time_limit: 2,
  max_cpu_extra_time: 0.5,
  max_wall_time_limit: 6,
  max_memory_limit: 128000,
  max_stack_limit: 64000,
  max_number_of_runs: 1,
  max_max_processes_and_or_threads: 20,
  max_max_file_size: 512,
  max_queue_size: 10,
};

export class Judge0Client {
  private readonly base: string;

  constructor(
    url: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly privateOrigin?: string,
    private readonly reviewExpiresAt?: number,
  ) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('Endereço local do executor inválido.');
    }
    if (
      (privateOrigin
        ? parsed.protocol !== 'https:' || parsed.origin !== privateOrigin
        : parsed.protocol !== 'http:' ||
          !['127.0.0.1', '[::1]'].includes(parsed.hostname)) ||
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
      if (!response.body) throw new Error();
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 2 * 1024 * 1024)
            throw new Error('Resposta excede limite.');
          chunks.push(part.value);
        }
      } finally {
        await reader.cancel();
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    } catch {
      throw new ExecutionRequestError(outcome);
    }
  }

  async verifyConfiguration(): Promise<void> {
    if (
      this.reviewExpiresAt !== undefined &&
      this.reviewExpiresAt <= Date.now()
    )
      throw new ExecutionConfigurationError();
    let anonymous: Response;
    try {
      anonymous = await this.fetchImpl(`${this.base}/languages`, {
        method: 'GET',
        headers: {},
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      await anonymous.body?.cancel();
    } catch {
      throw new ExecutionRequestError('unavailable');
    }
    if (anonymous.status !== 401) throw new ExecutionConfigurationError();

    const config = await this.request('/config_info');
    if (!config || typeof config !== 'object' || Array.isArray(config))
      throw new ExecutionConfigurationError();
    const values = config as Record<string, unknown>;
    if (
      disabledFeatures.some((feature) => values[feature] !== false) ||
      Object.entries(maximumLimits).some(([field, max]) => {
        const value = values[field];
        return (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value <= 0 ||
          value > max
        );
      })
    )
      throw new ExecutionConfigurationError();
  }

  async findCLanguageId(): Promise<number> {
    const languages = await this.request('/languages');
    if (!Array.isArray(languages))
      throw new ExecutionRequestError('unavailable');
    const language = languages.find((item: unknown) => {
      if (
        !item ||
        typeof item !== 'object' ||
        !('name' in item) ||
        !('id' in item)
      )
        return false;
      return (
        typeof item.name === 'string' &&
        /^C \((?:GCC|Clang)/i.test(item.name) &&
        typeof item.id === 'number' &&
        Number.isSafeInteger(item.id) &&
        item.id > 0
      );
    }) as { id: number } | undefined;
    if (!language) throw new ExecutionConfigurationError();
    return language.id;
  }

  async submit(input: {
    languageId: number;
    sourceCode: string;
    stdin: string;
  }): Promise<string> {
    if (!Number.isSafeInteger(input.languageId) || input.languageId < 1)
      throw new Error('Linguagem do executor inválida.');
    await this.verifyConfiguration();
    const base64 = (value: string) =>
      Buffer.from(value, 'utf8').toString('base64');
    const result = await this.request(
      '/submissions?base64_encoded=true&wait=false',
      {
        language_id: input.languageId,
        source_code: base64(input.sourceCode),
        stdin: base64(input.stdin),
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

  async status(
    id: string,
    expectedOutput: string,
    captureOutput?: (output: Buffer) => void,
  ): Promise<ExecutionStatus> {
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
      case 3: {
        if (
          !('stdout' in result) ||
          (result.stdout !== null && typeof result.stdout !== 'string')
        )
          throw new ExecutionRequestError('unavailable');
        // Judge0 wraps its Base64 representation in lines; these line breaks
        // belong to the transport, not to the program's decoded output.
        const encoded = (result.stdout ?? '').replace(/\r?\n/g, '');
        if (
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
            encoded,
          )
        )
          throw new ExecutionRequestError('unavailable');
        const stdout = Buffer.from(encoded, 'base64');
        if (stdout.toString('base64') !== encoded)
          throw new ExecutionRequestError('unavailable');
        if (stdout.equals(Buffer.from(expectedOutput, 'utf8')))
          return 'accepted';
        captureOutput?.(stdout);
        return 'wrong_answer';
      }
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

export function configuredJudge0Client(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
) {
  if (env.NODE_ENV !== 'production')
    return new Judge0Client(
      env.JUDGE0_URL ?? 'http://127.0.0.1:2358',
      env.JUDGE0_AUTH_TOKEN ?? '',
      fetchImpl,
    );
  const origin = env.JUDGE0_PRIVATE_ORIGIN ?? '';
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error('Origem privada do executor obrigatória.');
  }
  const hostname = parsed.hostname;
  const privateHost =
    hostname.endsWith('.internal') ||
    /^10\.(?:\d{1,3}\.){2}\d{1,3}$/.test(hostname) ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname);
  if (
    env.EXECUTOR_MODE !== 'validated-private' ||
    !privateHost ||
    !env.EXECUTOR_REVIEW_ID?.trim() ||
    !/^sha256:[a-f0-9]{64}$/.test(env.EXECUTOR_APPROVED_IMAGE ?? '') ||
    !(Date.parse(env.EXECUTOR_REVIEW_EXPIRES_AT ?? '') > Date.now())
  )
    throw new Error(
      'Executor de produção exige avaliação vigente e infraestrutura privada.',
    );
  return new Judge0Client(
    env.JUDGE0_URL ?? '',
    env.JUDGE0_AUTH_TOKEN ?? '',
    fetchImpl,
    origin,
    Date.parse(env.EXECUTOR_REVIEW_EXPIRES_AT!),
  );
}
