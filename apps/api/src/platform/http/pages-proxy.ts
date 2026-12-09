import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { RequestHandler } from 'express';

export function pagesProxy(
  env: NodeJS.ProcessEnv = process.env,
): RequestHandler | undefined {
  const secret = env.PAGES_PROXY_SECRET;
  if (!secret && env.RENDER !== 'true') return;
  if (!secret || !/^[a-f0-9]{64}$/.test(secret))
    throw new Error(
      'PAGES_PROXY_SECRET deve conter 64 caracteres hexadecimais.',
    );

  const expected = Buffer.from(secret);
  return (req, res, next) => {
    const monitoring =
      (req.method === 'GET' || req.method === 'HEAD') &&
      (req.path === '/api/health/live' || req.path === '/api/health/ready');
    if (monitoring) return next();

    const provided = Buffer.from(req.get('x-codeclass-proxy-secret') ?? '');
    const clientIp = req.get('x-codeclass-client-ip');
    if (
      provided.length !== expected.length ||
      !timingSafeEqual(provided, expected) ||
      !clientIp ||
      !isIP(clientIp)
    ) {
      res
        .status(403)
        .json({ message: 'Acesso reservado ao Cloudflare Pages.' });
      return;
    }

    // O Express usa este endereço no limite de requisições por IP.
    req.headers['x-forwarded-for'] = clientIp;
    next();
  };
}
