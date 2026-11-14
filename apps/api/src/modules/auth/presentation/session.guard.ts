import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../application/auth.service';
import { sessionToken } from './session-cookie';

export type AuthenticatedRequest = Request & {
  auth: Awaited<ReturnType<AuthService['authenticate']>>;
};

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.auth = await this.auth.authenticate(sessionToken(request));
    return true;
  }
}

export type OptionalAuthenticatedRequest = Request & {
  auth?: Awaited<ReturnType<AuthService['authenticate']>>;
};

@Injectable()
export class OptionalSessionGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context
      .switchToHttp()
      .getRequest<OptionalAuthenticatedRequest>();
    const token = sessionToken(request);
    if (token !== undefined) request.auth = await this.auth.authenticate(token);
    return true;
  }
}
