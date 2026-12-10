import { stripVTControlCharacters } from 'node:util';
import { concurrently } from 'concurrently';

const { commands, result } = concurrently(
  [
    { name: 'api', command: 'npm run dev -w @codeclass/api' },
    { name: 'api-build', command: 'npm run build:watch -w @codeclass/api' },
    { name: 'web', command: 'npm run dev -w @codeclass/web' },
  ],
  { prefix: 'name', killOthersOn: ['failure', 'success'] },
);

let apiStarted = false;
let buildReady = false;
let address;
let announced = false;
let timer;
for (const command of commands) {
  let recent = '';
  command.stdout.subscribe((chunk) => {
    recent = (recent + stripVTControlCharacters(String(chunk))).slice(-2048);
    if (
      command.name === 'api' &&
      recent.includes('Nest application successfully started')
    )
      apiStarted = true;
    if (command.name === 'api-build' && recent.includes('Found 0 errors.'))
      buildReady = true;
    if (command.name === 'web')
      address =
        recent.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+\/)/)?.[1] ?? address;
    if (!announced && apiStarted && buildReady && address) {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (commands.every((child) => child.state === 'started')) {
          announced = true;
          const displayAddress =
            process.env.CODECLASS_DEMO === '1'
              ? `${process.env.FRONTEND_ORIGIN}/`
              : address;
          console.log(`\nAcesse o CodeClass: ${displayAddress}\n`);
          try {
            const response = await fetch(`${address}api/health/ready`, {
              signal: AbortSignal.timeout(3000),
            });
            if (!response.ok) throw new Error('API indisponível');
          } catch {
            console.error(
              'A API ainda não está pronta. Verifique se o Docker está em execução e execute npm run setup em outro terminal.',
            );
          }
        }
      }, 1000);
    }
  });
}

await result.catch(() => {
  process.exitCode = 1;
});
clearTimeout(timer);
