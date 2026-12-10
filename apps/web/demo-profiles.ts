import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';

type Profile = {
  key: string;
  label: string;
  email: string;
  password: string;
};

export function demoProfiles(apiOrigin: string, webOrigin: string): Plugin {
  return {
    name: 'codeclass-demo-profiles',
    apply: 'serve',
    async configureServer(server) {
      const root = fileURLToPath(new URL('../../', import.meta.url));
      let profiles: Profile[];
      try {
        const result = await promisify(execFile)(
          process.execPath,
          ['--import', 'tsx', 'apps/api/prisma/demo-profiles.ts'],
          { cwd: root },
        );
        profiles = JSON.parse(result.stdout) as Profile[];
      } catch {
        throw new Error(
          'Não foi possível provisionar os perfis de teste locais.',
        );
      }

      const host = new URL(webOrigin).host;
      server.middlewares.use('/__codeclass_demo', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        if (
          req.socket.remoteAddress !== '127.0.0.1' ||
          req.headers.host !== host
        ) {
          res.writeHead(403).end();
          return;
        }
        if (req.method === 'GET' && req.url === '/') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify(
              profiles.map(({ key, label, email }) => ({
                key,
                label,
                ...(key === 'pending' ? { pendingEmail: email } : {}),
              })),
            ),
          );
          return;
        }
        if (req.method !== 'POST' || req.headers.origin !== webOrigin) {
          res.writeHead(403).end();
          return;
        }
        const profile = profiles.find(({ key }) => req.url === `/${key}`);
        if (!profile) {
          res.writeHead(404).end();
          return;
        }
        try {
          const result = await fetch(`${apiOrigin}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: webOrigin },
            body: JSON.stringify({
              email: profile.email,
              password: profile.password,
            }),
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
          });
          const cookies = result.headers.getSetCookie();
          await result.body?.cancel();
          if (!result.ok) {
            res.writeHead(result.status).end();
            return;
          }
          res.writeHead(204, { 'Set-Cookie': cookies }).end();
        } catch {
          res.writeHead(503).end();
        }
      });
    },
  };
}
