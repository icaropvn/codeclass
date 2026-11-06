export function readAuthConfig(env: NodeJS.ProcessEnv = process.env) {
  const production = env.NODE_ENV === 'production';
  const origin =
    env.FRONTEND_ORIGIN ?? (production ? '' : 'http://127.0.0.1:5173');
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error('FRONTEND_ORIGIN deve ser uma origem valida.');
  }
  if (
    parsed.origin !== origin ||
    !['http:', 'https:'].includes(parsed.protocol) ||
    (production && parsed.protocol !== 'https:')
  ) {
    throw new Error(
      'FRONTEND_ORIGIN deve ser uma origem valida; producao exige HTTPS.',
    );
  }
  const host = env.SMTP_HOST ?? (production ? '' : '127.0.0.1');
  const port = env.SMTP_PORT ?? '1025';
  const from =
    env.SMTP_FROM ?? (production ? '' : 'CodeClass <no-reply@codeclass.local>');
  const user = env.SMTP_USER;
  const password = env.SMTP_PASSWORD;
  if (
    !host ||
    !from ||
    !/^\d+$/.test(port) ||
    Number(port) < 1 ||
    Number(port) > 65535 ||
    (production && (!user || !password))
  ) {
    throw new Error('Configuracao SMTP invalida ou incompleta.');
  }
  return {
    origin,
    production,
    host,
    port: Number(port),
    from,
    user,
    password,
    secure: env.SMTP_SECURE === 'true',
    requireTLS: production && env.SMTP_SECURE !== 'true',
  };
}
