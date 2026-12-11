import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { PlansService } from './plans.service';

@Injectable()
export class ContentAccessService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PlansService) private readonly plans: PlansService,
  ) {}

  async transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: {
      isolationLevel: Prisma.TransactionIsolationLevel;
      timeout?: number;
    },
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(operation, options);
      } catch (error) {
        const details =
          error instanceof Prisma.PrismaClientKnownRequestError
            ? (error.meta?.driverAdapterError as
                { cause?: { originalCode?: string } } | undefined)
            : undefined;
        const retryable =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === 'P2034' ||
            (error.code === 'P2010' &&
              details?.cause?.originalCode === '40001'));
        if (!retryable) throw error;
        if (attempt === 2)
          throw new ServiceUnavailableException(
            'O acesso mudou durante a consulta. Tente novamente.',
          );
      }
    }
    throw new ServiceUnavailableException(
      'Não foi possível concluir a operação.',
    );
  }

  async where(
    userId: string | null,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Prisma.ActivityWhereInput> {
    if (userId && (await this.allowsStudentFeatures(userId, db))) return {};
    const preview = userId
      ? await db.$queryRaw<{ id: string }[]>`
          SELECT id FROM (
            SELECT a.id, row_number() OVER (PARTITION BY a."trackId" ORDER BY a.position, a.id) AS rank
            FROM "Activity" a JOIN "LearningTrack" t ON t.id = a."trackId"
            WHERE a.published AND t.published
          ) ranked WHERE rank <= 4
        `
      : await db.activity.findMany({
          where: {
            published: true,
            track: { slug: 'introducao-a-c', published: true },
          },
          orderBy: { position: 'asc' },
          take: 3,
          select: { id: true },
        });
    return {
      OR: [
        { id: { in: preview.map(({ id }) => id) } },
        ...(userId
          ? [
              {
                assignments: {
                  some: {
                    classroom: {
                      archivedAt: null,
                      members: { some: { userId } },
                    },
                  },
                },
              },
            ]
          : []),
      ],
    };
  }

  async allowsStudentFeatures(userId: string, db: Prisma.TransactionClient) {
    return (await this.plans.effectivePlan(userId, db)) !== 'ENTUSIASTA';
  }

  async requireStudentFeatures(userId: string, db: Prisma.TransactionClient) {
    await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR SHARE`;
    if (!(await this.allowsStudentFeatures(userId, db)))
      throw new ForbiddenException('Plano Estudante ou Acadêmico necessário.');
  }

  async require(
    userId: string | null,
    trackId: string,
    activityId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (db !== this.prisma && userId) {
      await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR SHARE`;
      await db.$queryRaw`
        SELECT m.id FROM "ClassroomMember" m
        JOIN "Classroom" c ON c.id = m."classroomId"
        JOIN "ClassroomAssignment" a ON a."classroomId" = c.id
        WHERE m."userId" = ${userId}::uuid AND a."activityId" = ${activityId}::uuid
          AND c."archivedAt" IS NULL
        FOR SHARE OF m, c, a
      `;
    }
    const scope = await this.where(userId, db);
    const activity = await db.activity.findFirst({
      where: {
        id: activityId,
        trackId,
        published: true,
        track: { published: true },
        AND: [scope],
      },
      select: { id: true },
    });
    if (!activity) throw new NotFoundException('Atividade não encontrada.');
  }
}
