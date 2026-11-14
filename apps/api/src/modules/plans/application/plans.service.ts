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
      process.env.NODE_ENV !== 'production' &&
      ['127.0.0.1', 'localhost', '::1'].includes(host) &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(frontendHost)
    );
  }

  async status(userId: string, db: Prisma.TransactionClient = this.prisma) {
    if (!this.available()) return { available: false, active: false };
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { academicTestActive: true },
    });
    if (!user) throw new UnauthorizedException();
    return { available: true, active: user.academicTestActive };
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
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { academicTestActive: true, studentTestActive: true },
    });
    if (!user) throw new UnauthorizedException();
    const available = this.available();
    return {
      available,
      plan:
        available && user.academicTestActive
          ? ('ACADEMICO' as const)
          : available && user.studentTestActive
            ? ('ESTUDANTE' as const)
            : ('ENTUSIASTA' as const),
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
