import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/presentation/session.guard';

@Injectable()
export class SubmissionRateGuard implements CanActivate {
  private readonly attempts = new Map<
    string,
    { count: number; expires: number }
  >();

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.method !== 'POST') return true;
    const now = Date.now();
    for (const [key, entry] of this.attempts)
      if (entry.expires <= now) this.attempts.delete(key);
    const key = request.auth.user.id;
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
