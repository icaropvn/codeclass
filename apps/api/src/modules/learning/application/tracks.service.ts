import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { ContentEditorService } from './content-editor.service';
import type {
  TrackWriteDto,
  TrackEditDto,
} from '../presentation/tracks.controller';
@Injectable()
export class TracksService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentEditorService) private readonly editor: ContentEditorService,
  ) {}
  list(actor: { userId: string; sessionId: string }) {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, actor);
      return tx.learningTrack.findMany({ orderBy: { position: 'asc' } });
    });
  }
  async write(
    actor: { userId: string; sessionId: string },
    input: TrackWriteDto | TrackEditDto,
    id?: string,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.editor.authorize(tx, actor);
        const {
          slug,
          title,
          description,
          topic,
          difficulty,
          position,
          published,
        } = input;
        const data = {
          slug,
          title,
          description,
          topic,
          difficulty,
          position,
          published,
        };
        if (!id) return tx.learningTrack.create({ data });
        const current = await tx.learningTrack.findUnique({
          where: { id },
          select: { slug: true },
        });
        if (current?.slug === 'introducao-a-c' && slug !== current.slug)
          throw new BadRequestException(
            'O identificador da trilha de prévia deve ser preservado.',
          );
        const result = await tx.learningTrack.updateMany({
          where: { id, revision: (input as TrackEditDto).expectedRevision },
          data: { ...data, revision: { increment: 1 } },
        });
        if (!result.count) {
          if (!(await tx.learningTrack.count({ where: { id } })))
            throw new NotFoundException();
          throw new ConflictException('A trilha foi alterada.');
        }
        return tx.learningTrack.findUniqueOrThrow({ where: { id } });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException(
          'Identificador ou posição de trilha já utilizados.',
        );
      throw error;
    }
  }
}
