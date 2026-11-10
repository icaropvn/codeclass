import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  Prisma,
  type SubmissionStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';

type EventKind = 'SUBMISSION' | 'COMPLETION';
type Cursor = { time: Date; kind: EventKind; id: string };
type HistoryEvent = {
  id: string;
  kind: EventKind;
  occurredAt: Date;
  activityTitle: string;
  trackTitle: string;
  status: SubmissionStatus | null;
  xp: number | null;
  points: number | null;
  activityId: string | null;
  trackId: string | null;
};

function parseCursor(value?: string): Cursor | null {
  if (!value) return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.toString('base64url') !== value) throw new Error();
    const parsed: unknown = JSON.parse(bytes.toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 3) throw new Error();
    const [time, kind, id]: unknown[] = parsed;
    if (
      typeof time !== 'string' ||
      typeof id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      ) ||
      (kind !== 'SUBMISSION' && kind !== 'COMPLETION')
    )
      throw new Error();
    const date = new Date(time);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== time)
      throw new Error();
    return { time: date, kind, id };
  } catch {
    throw new BadRequestException('Cursor de histórico inválido.');
  }
}

function equalTimeFilter(
  kind: EventKind,
  cursor: Cursor,
): { id?: { lt: string } } | null {
  if (kind < cursor.kind) return {};
  if (kind === cursor.kind) return { id: { lt: cursor.id } };
  return null;
}

function encodeCursor(event: HistoryEvent) {
  return Buffer.from(
    JSON.stringify([event.occurredAt.toISOString(), event.kind, event.id]),
    'utf8',
  ).toString('base64url');
}

@Injectable()
export class ProgressHistoryService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(userId: string, cursorValue?: string) {
    const cursor = parseCursor(cursorValue);
    const submissionsWhere: Prisma.SubmissionWhereInput = { userId };
    const completionsWhere: Prisma.ActivityCompletionWhereInput = { userId };
    if (cursor) {
      const subEqual = equalTimeFilter('SUBMISSION', cursor);
      const completionEqual = equalTimeFilter('COMPLETION', cursor);
      submissionsWhere.OR = [
        { createdAt: { lt: cursor.time } },
        ...(subEqual ? [{ createdAt: cursor.time, ...subEqual }] : []),
      ];
      completionsWhere.OR = [
        { completedAt: { lt: cursor.time } },
        ...(completionEqual
          ? [{ completedAt: cursor.time, ...completionEqual }]
          : []),
      ];
    }
    const activity = {
      select: {
        id: true,
        trackId: true,
        published: true,
        track: { select: { published: true } },
      },
    } as const;
    const [submissions, completions] = await Promise.all([
      this.prisma.submission.findMany({
        where: submissionsWhere,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 21,
        select: {
          id: true,
          createdAt: true,
          status: true,
          activityTitle: true,
          trackTitle: true,
          activity,
        },
      }),
      this.prisma.activityCompletion.findMany({
        where: completionsWhere,
        orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
        take: 21,
        select: {
          id: true,
          completedAt: true,
          xp: true,
          points: true,
          activityTitle: true,
          trackTitle: true,
          activity,
        },
      }),
    ]);
    const events: HistoryEvent[] = [
      ...submissions.map((item): HistoryEvent => ({
        id: item.id,
        kind: 'SUBMISSION',
        occurredAt: item.createdAt,
        activityTitle: item.activityTitle,
        trackTitle: item.trackTitle,
        status: item.status,
        xp: null,
        points: null,
        activityId:
          item.activity.published && item.activity.track.published
            ? item.activity.id
            : null,
        trackId:
          item.activity.published && item.activity.track.published
            ? item.activity.trackId
            : null,
      })),
      ...completions.map((item): HistoryEvent => ({
        id: item.id,
        kind: 'COMPLETION',
        occurredAt: item.completedAt,
        activityTitle: item.activityTitle,
        trackTitle: item.trackTitle,
        status: null,
        xp: item.xp,
        points: item.points,
        activityId:
          item.activity.published && item.activity.track.published
            ? item.activity.id
            : null,
        trackId:
          item.activity.published && item.activity.track.published
            ? item.activity.trackId
            : null,
      })),
    ];
    events.sort(
      (a, b) =>
        b.occurredAt.getTime() - a.occurredAt.getTime() ||
        (a.kind === b.kind ? 0 : a.kind > b.kind ? -1 : 1) ||
        (a.id === b.id ? 0 : a.id > b.id ? -1 : 1),
    );
    const items = events.slice(0, 20);
    return {
      items,
      nextCursor:
        events.length > 20 ? encodeCursor(items[items.length - 1]) : null,
    };
  }
}
