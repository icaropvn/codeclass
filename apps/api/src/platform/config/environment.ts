export function readEnvironment(env: NodeJS.ProcessEnv = process.env) {
  const port = env.API_PORT ?? env.PORT ?? '3000';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('API_PORT ou PORT deve ser um inteiro entre 1 e 65535.');
  }

  let database: URL;
  try {
    database = new URL(env.DATABASE_URL ?? '');
  } catch {
    throw new Error('DATABASE_URL deve ser uma URL PostgreSQL valida.');
  }
  if (
    !['postgres:', 'postgresql:'].includes(database.protocol) ||
    !database.hostname ||
    database.pathname.length < 2
  ) {
    throw new Error('DATABASE_URL deve ser uma URL PostgreSQL valida.');
  }

  return {
    databaseUrl: database.toString(),
    host: env.API_HOST ?? (env.PORT === undefined ? '127.0.0.1' : '0.0.0.0'),
    port: Number(port),
  };
}
