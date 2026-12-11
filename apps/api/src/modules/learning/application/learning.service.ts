import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { activityContentVersion } from '../../../platform/activity-content-version';
import { ContentAccessService } from '../../plans/application/content-access.service';
import { publicCodeExample } from './public-code-examples';

@Injectable()
export class LearningService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}

  async listTracks(userId: string | null = null) {
    return this.access.transaction(
      async (tx) => {
        const scope = await this.access.where(userId, tx);
        const tracks = await tx.learningTrack.findMany({
          where: { published: true },
          orderBy: { position: 'asc' },
          select: {
            id: true,
            title: true,
            description: true,
            topic: true,
            difficulty: true,
            activities: {
              where: {
                published: true,
                AND: [scope],
                ...(userId && { completions: { none: { userId } } }),
              },
              orderBy: { position: 'asc' },
              take: 1,
              select: { id: true, title: true },
            },
            _count: {
              select: {
                activities: { where: { published: true, AND: [scope] } },
              },
            },
          },
        });
        return tracks.map(({ _count, activities, ...track }) => ({
          ...track,
          activityCount: _count.activities,
          nextActivity: activities[0] ?? null,
        }));
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getTrack(id: string, userId: string | null = null) {
    return this.access.transaction(
      async (tx) => {
        const scope = await this.access.where(userId, tx);
        const track = await tx.learningTrack.findFirst({
          where: { id, published: true },
          select: {
            id: true,
            title: true,
            description: true,
            topic: true,
            difficulty: true,
            _count: { select: { activities: { where: { published: true } } } },
            activities: {
              where: { published: true, AND: [scope] },
              orderBy: { position: 'asc' },
              select: { id: true, title: true, kind: true, position: true },
            },
          },
        });
        if (!track) throw new NotFoundException('Trilha nao encontrada.');
        const { _count, ...detail } = track;
        const completed = new Set(
          userId && track.activities.length
            ? (
                await tx.activityCompletion.findMany({
                  where: {
                    userId,
                    activityId: { in: track.activities.map(({ id }) => id) },
                  },
                  select: { activityId: true },
                })
              ).map(({ activityId }) => activityId)
            : [],
        );
        return {
          ...detail,
          hasLockedActivities: _count.activities > track.activities.length,
          activityCount: track.activities.length,
          activities: track.activities.map((activity) => ({
            ...activity,
            completed: completed.has(activity.id),
          })),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getActivity(trackId: string, id: string, userId: string | null = null) {
    return this.access.transaction(
      async (tx) => {
        await this.access.require(userId, trackId, id, tx);
        const activity = await tx.activity.findFirst({
          where: { id, trackId, published: true, track: { published: true } },
          select: {
            id: true,
            trackId: true,
            title: true,
            kind: true,
            position: true,
            content: true,
            starterCode: true,
            choiceOptions: true,
            correctOption: true,
            slug: true,
            track: { select: { slug: true } },
            gradingRevision: true,
            versionSecret: true,
          },
        });
        if (!activity) throw new NotFoundException('Atividade nao encontrada.');
        const cases =
          activity.gradingRevision === null
            ? []
            : await tx.activityTestCase.findMany({
                where: { activityId: id, revision: activity.gradingRevision },
                orderBy: { position: 'asc' },
                select: { position: true, stdin: true, expectedOutput: true },
              });
        const {
          gradingRevision,
          versionSecret,
          correctOption,
          slug,
          track,
          ...detail
        } = activity;
        return {
          ...detail,
          publicExample:
            activity.kind === 'CODING'
              ? publicCodeExample(track.slug, slug)
              : null,
          contentVersion: activityContentVersion(
            versionSecret,
            activity.id,
            activity.title,
            activity.content,
            gradingRevision,
            activity.starterCode,
            cases,
            { choiceOptions: activity.choiceOptions, correctOption },
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async requireCodingActivity(
    userId: string,
    trackId: string,
    activityId: string,
    db: Prisma.TransactionClient,
  ) {
    await this.access.require(userId, trackId, activityId, db);
    const activity = await db.activity.findFirst({
      where: {
        id: activityId,
        trackId,
        kind: 'CODING',
        published: true,
        track: { published: true },
      },
      select: { id: true },
    });
    if (!activity) throw new NotFoundException('Atividade não encontrada.');
  }

  async getDraft(userId: string, trackId: string, activityId: string) {
    return this.access.transaction(
      async (tx) => {
        await this.requireCodingActivity(userId, trackId, activityId, tx);
        const draft = await tx.activityDraft.findUnique({
          where: { userId_activityId: { userId, activityId } },
          select: { sourceCode: true, version: true, contentVersion: true },
        });
        return (
          draft ?? { sourceCode: null, version: null, contentVersion: null }
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async saveDraft(
    userId: string,
    trackId: string,
    activityId: string,
    sourceCode: string,
    expectedVersion: number | null,
    contentVersion: string | null,
  ) {
    return this.access.transaction(
      async (tx) => {
        await this.requireCodingActivity(userId, trackId, activityId, tx);
        if (expectedVersion === null) {
          try {
            return await tx.activityDraft.create({
              data: { userId, activityId, sourceCode, contentVersion },
              select: { sourceCode: true, version: true, contentVersion: true },
            });
          } catch (error) {
            if (
              error instanceof Prisma.PrismaClientKnownRequestError &&
              error.code === 'P2002'
            )
              throw new ConflictException('Rascunho alterado em outra sessão.');
            throw error;
          }
        }
        const drafts = await tx.activityDraft.updateManyAndReturn({
          where: { userId, activityId, version: expectedVersion },
          data: { sourceCode, contentVersion, version: { increment: 1 } },
          select: { sourceCode: true, version: true, contentVersion: true },
        });
        if (drafts.length !== 1)
          throw new ConflictException('Rascunho alterado em outra sessão.');
        return drafts[0];
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
