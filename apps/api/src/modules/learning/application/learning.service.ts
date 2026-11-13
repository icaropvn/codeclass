import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { activityContentVersion } from '../../../platform/activity-content-version';

@Injectable()
export class LearningService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listTracks() {
    const tracks = await this.prisma.learningTrack.findMany({
      where: { published: true },
      orderBy: { position: 'asc' },
      select: {
        id: true,
        title: true,
        description: true,
        _count: { select: { activities: { where: { published: true } } } },
      },
    });
    return tracks.map(({ _count, ...track }) => ({
      ...track,
      activityCount: _count.activities,
    }));
  }

  async getTrack(id: string) {
    const track = await this.prisma.learningTrack.findFirst({
      where: { id, published: true },
      select: {
        id: true,
        title: true,
        description: true,
        activities: {
          where: { published: true },
          orderBy: { position: 'asc' },
          select: { id: true, title: true, kind: true, position: true },
        },
      },
    });
    if (!track) throw new NotFoundException('Trilha nao encontrada.');
    return { ...track, activityCount: track.activities.length };
  }

  async getActivity(trackId: string, id: string) {
    return this.prisma.$transaction(
      async (tx) => {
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
        const { gradingRevision, versionSecret, ...detail } = activity;
        return {
          ...detail,
          contentVersion: activityContentVersion(
            versionSecret,
            activity.id,
            activity.title,
            activity.content,
            gradingRevision,
            activity.starterCode,
            cases,
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async requireCodingActivity(trackId: string, activityId: string) {
    const activity = await this.prisma.activity.findFirst({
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
    await this.requireCodingActivity(trackId, activityId);
    const draft = await this.prisma.activityDraft.findUnique({
      where: { userId_activityId: { userId, activityId } },
      select: { sourceCode: true, version: true, contentVersion: true },
    });
    return draft ?? { sourceCode: null, version: null, contentVersion: null };
  }

  async saveDraft(
    userId: string,
    trackId: string,
    activityId: string,
    sourceCode: string,
    expectedVersion: number | null,
    contentVersion: string | null,
  ) {
    await this.requireCodingActivity(trackId, activityId);
    if (expectedVersion === null) {
      try {
        return await this.prisma.activityDraft.create({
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
    const drafts = await this.prisma.activityDraft.updateManyAndReturn({
      where: { userId, activityId, version: expectedVersion },
      data: { sourceCode, contentVersion, version: { increment: 1 } },
      select: { sourceCode: true, version: true, contentVersion: true },
    });
    if (drafts.length !== 1)
      throw new ConflictException('Rascunho alterado em outra sessão.');
    return drafts[0];
  }
}
