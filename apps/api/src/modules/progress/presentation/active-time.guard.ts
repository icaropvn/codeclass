import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/presentation/session.guard';

@Injectable()
export class ActiveTimeRateGuard implements CanActivate {
  private readonly requests = new Map<
    string,
    { count: number; expires: number }
  >();

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const now = Date.now();
    for (const [id, value] of this.requests)
      if (value.expires <= now) this.requests.delete(id);
    let counter = this.requests.get(request.auth.user.id);
    if (!counter) {
      if (this.requests.size >= 10_000)
        throw new HttpException('Muitas requisições.', 429);
      counter = { count: 0, expires: now + 60_000 };
      this.requests.set(request.auth.user.id, counter);
    }
    if (++counter.count > 120)
      throw new HttpException('Muitas requisições.', 429);
    return true;
  }
}
