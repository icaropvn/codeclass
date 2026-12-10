import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../platform/database/prisma.service';
import { ContentEditorService } from '../learning/application/content-editor.service';
import { ContentAccessService } from '../plans/application/content-access.service';
import type { AssessmentWriteDto, ChallengeWriteDto } from './assessments.dto';
import { awardAchievements } from './achievements';
export type EditorActor = { userId: string; sessionId: string };
@Injectable()
export class SelectionsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentEditorService) private readonly editor: ContentEditorService,
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}
  adminList(actor: EditorActor, kind: 'assessment' | 'challenge') {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, actor);
      if (kind === 'assessment') {
        const rows = await tx.assessment.findMany({
          include: { items: { orderBy: { position: 'asc' } } },
          orderBy: { id: 'asc' },
          take: 100,
        });
        return rows.map(({ items, ...row }) => ({
          ...row,
          activityIds: items.map((i) => i.activityId),
        }));
      }
      const rows = await tx.challenge.findMany({
        include: { activities: { orderBy: { position: 'asc' } } },
        orderBy: { id: 'asc' },
        take: 100,
      });
      return rows.map(({ activities, ...row }) => ({
        ...row,
        activityIds: activities.map((i) => i.activityId),
      }));
    });
  }
  async write(
    actor: EditorActor,
    input: AssessmentWriteDto | ChallengeWriteDto,
    kind: 'assessment' | 'challenge',
    id?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, actor);
      const activities = await tx.activity.findMany({
        where: {
          id: { in: input.activityIds },
          published: true,
          track: { published: true },
        },
        include: { testCases: true },
      });
      if (activities.length !== input.activityIds.length)
        throw new BadRequestException('Selecione atividades publicadas.');
      if (
        kind === 'assessment' &&
        activities.some(
          (a) =>
            a.kind === 'THEORY' ||
            (a.kind === 'CODING' &&
              !a.testCases.some((c) => c.revision === a.gradingRevision)),
        )
      )
        throw new BadRequestException('A prova exige atividades avaliáveis.');
      const selection = input.activityIds.map((activityId, i) => ({
        activityId,
        position: i + 1,
      }));
      if (kind === 'assessment') {
        const data = {
          title: input.title,
          published: input.published,
          durationSeconds: (input as AssessmentWriteDto).durationSeconds,
        };
        if (!id)
          return tx.assessment.create({
            data: { ...data, items: { create: selection } },
          });
        const saved = await tx.assessment.updateMany({
          where: { id, revision: input.expectedRevision ?? 0 },
          data: { ...data, revision: { increment: 1 } },
        });
        if (!saved.count)
          throw new ConflictException('Prova ausente ou alterada.');
        await tx.assessmentItem.deleteMany({ where: { assessmentId: id } });
        await tx.assessmentItem.createMany({
          data: selection.map((item) => ({ ...item, assessmentId: id! })),
        });
        return tx.assessment.findUniqueOrThrow({ where: { id } });
      }
      const challenge = input as ChallengeWriteDto;
      const startsAt = new Date(challenge.startsAt),
        endsAt = new Date(challenge.endsAt);
      if (endsAt <= startsAt)
        throw new BadRequestException('Período inválido.');
      const data = {
        title: input.title,
        published: input.published,
        startsAt,
        endsAt,
      };
      if (!id)
        return tx.challenge.create({
          data: { ...data, activities: { create: selection } },
        });
      const saved = await tx.challenge.updateMany({
        where: { id, revision: input.expectedRevision ?? 0 },
        data: { ...data, revision: { increment: 1 } },
      });
      if (!saved.count)
        throw new ConflictException('Desafio ausente ou alterado.');
      await tx.challengeActivity.deleteMany({ where: { challengeId: id } });
      await tx.challengeActivity.createMany({
        data: selection.map((item) => ({ ...item, challengeId: id! })),
      });
      return tx.challenge.findUniqueOrThrow({ where: { id } });
    });
  }
  async list(userId: string, kind: 'assessment' | 'challenge') {
    return this.access.transaction(
      async (tx) => {
        const scope = await this.access.where(userId, tx);
        const allowed = await tx.activity.findMany({
          where: { published: true, track: { published: true }, AND: [scope] },
          select: { id: true, title: true, trackId: true },
        });
        const allowedById = new Map(
          allowed.map((activity) => [activity.id, activity]),
        );
        if (kind === 'assessment') {
          const rows = await tx.assessment.findMany({
            where: { published: true },
            include: { items: true },
            orderBy: { id: 'asc' },
            take: 100,
          });
          return rows
            .filter(
              (r) =>
                r.items.length &&
                r.items.every((i) => allowedById.has(i.activityId)),
            )
            .map((r) => ({
              id: r.id,
              title: r.title,
              revision: r.revision,
              durationSeconds: r.durationSeconds,
            }));
        }
        const now = new Date();
        const rows = await tx.challenge.findMany({
          where: {
            published: true,
            startsAt: { lte: now },
            endsAt: { gt: now },
          },
          include: { activities: { orderBy: { position: 'asc' } } },
          orderBy: { endsAt: 'asc' },
          take: 100,
        });
        const completed = await tx.activityCompletion.findMany({
          where: { userId },
          select: { activityId: true },
        });
        const done = new Set(completed.map((c) => c.activityId));
        return rows
          .filter(
            (r) =>
              r.activities.length &&
              r.activities.every((a) => allowedById.has(a.activityId)),
          )
          .map(({ activities, ...r }) => ({
            ...r,
            activityIds: activities.map((a) => a.activityId),
            activities: activities.map(({ activityId }) => ({
              ...allowedById.get(activityId)!,
              completed: done.has(activityId),
            })),
            completed: activities.filter((a) => done.has(a.activityId)).length,
          }));
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  achievements(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "User" WHERE id = ${userId}::uuid FOR KEY SHARE
      `;
      if (!users.length) throw new NotFoundException();
      await awardAchievements(tx, userId);
      return tx.userAchievement.findMany({
        where: { userId },
        select: { key: true, awardedAt: true },
        orderBy: { key: 'asc' },
      });
    });
  }
}
