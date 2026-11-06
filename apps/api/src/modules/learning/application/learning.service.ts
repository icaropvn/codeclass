import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../platform/database/prisma.service';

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
    const activity = await this.prisma.activity.findFirst({
      where: { id, trackId, published: true, track: { published: true } },
      select: {
        id: true,
        trackId: true,
        title: true,
        kind: true,
        position: true,
        content: true,
        starterCode: true,
      },
    });
    if (!activity) throw new NotFoundException('Atividade nao encontrada.');
    return activity;
  }
}
