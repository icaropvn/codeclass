import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';

const responseFields = {
  id: true,
  requestKey: true,
  sourceCode: true,
  status: true,
  createdAt: true,
} as const;

@Injectable()
export class SubmissionsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async requireActivity(trackId: string, activityId: string) {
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

  async record(
    userId: string,
    trackId: string,
    activityId: string,
    requestKey: string,
    sourceCode: string,
  ) {
    await this.requireActivity(trackId, activityId);
    try {
      return await this.prisma.submission.create({
        data: { userId, activityId, requestKey, sourceCode },
        select: responseFields,
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      )
        throw error;
      const existing = await this.prisma.submission.findUnique({
        where: { userId_requestKey: { userId, requestKey } },
        select: { ...responseFields, activityId: true },
      });
      if (
        !existing ||
        existing.activityId !== activityId ||
        existing.sourceCode !== sourceCode
      )
        throw new ConflictException(
          'Chave de envio já utilizada para outra tentativa.',
        );
      return {
        id: existing.id,
        requestKey: existing.requestKey,
        sourceCode: existing.sourceCode,
        status: existing.status,
        createdAt: existing.createdAt,
      };
    }
  }

  async list(userId: string, trackId: string, activityId: string) {
    await this.requireActivity(trackId, activityId);
    return this.prisma.submission.findMany({
      where: { userId, activityId },
      select: responseFields,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
  }

  async get(userId: string, trackId: string, activityId: string, id: string) {
    await this.requireActivity(trackId, activityId);
    const submission = await this.prisma.submission.findFirst({
      where: { id, userId, activityId },
      select: responseFields,
    });
    if (!submission) throw new NotFoundException('Tentativa não encontrada.');
    return submission;
  }
}
