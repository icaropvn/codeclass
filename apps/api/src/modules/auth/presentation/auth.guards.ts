import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { readAuthConfig } from '../application/auth-config';

@Injectable()
export class OriginGuard implements CanActivate {
  private readonly origin = readAuthConfig().origin;
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    if (req.method === 'GET' || req.method === 'HEAD') return true;
    if (req.get('origin') !== this.origin)
      throw new ForbiddenException('Origem não permitida.');
    return true;
  }
}

@Injectable()
export class AuthRateGuard implements CanActivate {
  private readonly attempts = new Map<
    string,
    { count: number; expires: number }
  >();
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    const route = req.route.path as string;
    if (req.method !== 'POST' || route.endsWith('/logout')) return true;
    const now = Date.now();
    for (const [key, entry] of this.attempts)
      if (entry.expires <= now) this.attempts.delete(key);
    const key = `${req.ip ?? req.socket.remoteAddress ?? 'unknown'}:${route}`;
    let entry = this.attempts.get(key);
    if (!entry) {
      if (this.attempts.size >= 10_000)
        throw new HttpException(
          'Muitas tentativas. Tente novamente mais tarde.',
          429,
        );
      entry = { count: 0, expires: now + 60_000 };
      this.attempts.set(key, entry);
    }
    if (++entry.count > 10)
      throw new HttpException(
        'Muitas tentativas. Tente novamente mais tarde.',
        429,
      );
    return true;
  }
}
