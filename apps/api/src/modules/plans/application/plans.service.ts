import { billingEnabled } from '../../billing/stripe-client';
import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../../platform/database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';

@Injectable()
export class PlansService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  available() {
    const host = process.env.API_HOST ?? '127.0.0.1';
    const origin = process.env.FRONTEND_ORIGIN ?? 'http://127.0.0.1:5173';
    let frontendHost: string;
    try {
      frontendHost = new URL(origin).hostname;
    } catch {
      return false;
    }
    return (
      !billingEnabled() &&
      process.env.NODE_ENV !== 'production' &&
      ['127.0.0.1', 'localhost', '::1'].includes(host) &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(frontendHost)
    );
  }

  async effectivePlan(
    userId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { academicTestActive: true, studentTestActive: true },
    });
    if (!user) throw new UnauthorizedException();
    if (billingEnabled()) {
      const subscription = await db.subscription.findUnique({
        where: { userId },
        select: { status: true, validUntil: true, plan: true },
      });
      if (
        subscription &&
        subscription.status === 'active' &&
        subscription.validUntil &&
        subscription.validUntil > new Date() &&
        ['ESTUDANTE', 'ACADEMICO'].includes(subscription.plan)
      )
        return subscription.plan as 'ESTUDANTE' | 'ACADEMICO';
      return 'ENTUSIASTA' as const;
    }
    return this.available() && user.academicTestActive
      ? ('ACADEMICO' as const)
      : this.available() && user.studentTestActive
        ? ('ESTUDANTE' as const)
        : ('ENTUSIASTA' as const);
  }

  async status(userId: string, db: Prisma.TransactionClient = this.prisma) {
    if (!this.available() && !billingEnabled())
      return { available: false, active: false };
    return {
      available: true,
      active: (await this.effectivePlan(userId, db)) === 'ACADEMICO',
    };
  }

  async setStatus(userId: string, active: boolean) {
    if (!this.available())
      throw new ForbiddenException('Plano de teste indisponível.');
    const result = await this.prisma.user.updateMany({
      where: { id: userId },
      data: { academicTestActive: active },
    });
    if (!result.count) throw new UnauthorizedException();
    return { available: true, active };
  }

  async learningPlan(userId: string) {
    return {
      available: this.available(),
      plan: await this.effectivePlan(userId),
    };
  }

  async setLearningPlan(
    userId: string,
    plan: 'ENTUSIASTA' | 'ESTUDANTE' | 'ACADEMICO',
  ) {
    if (!this.available())
      throw new ForbiddenException('Plano de teste indisponível.');
    const result = await this.prisma.user.updateMany({
      where: { id: userId },
      data: {
        academicTestActive: plan === 'ACADEMICO',
        studentTestActive: plan === 'ESTUDANTE',
      },
    });
    if (!result.count) throw new UnauthorizedException();
    return { available: true, plan };
  }
}
