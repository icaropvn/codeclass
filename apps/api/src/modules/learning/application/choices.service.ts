import { awardAchievements } from '../../assessments/achievements';
import { recordDailyActivity } from '../../assessments/daily-challenges';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContentAccessService } from '../../plans/application/content-access.service';
import { activityContentVersion } from '../../../platform/activity-content-version';
import {
  XP_PER_ACTIVITY,
  POINTS_PER_ACTIVITY,
} from '../../progress/application/rewards';
@Injectable()
export class ChoicesService {
  constructor(
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}
  answer(
    userId: string,
    trackId: string,
    activityId: string,
    input: { requestKey: string; option: number; contentVersion: string },
  ) {
    return this.access.transaction(async (tx) => {
      // Serialize answers for this user; repeated keys cannot race reward creation.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      await this.access.require(userId, trackId, activityId, tx);
      const activity = await tx.activity.findFirst({
        where: { id: activityId, kind: 'MULTIPLE_CHOICE' },
        include: { track: true },
      });
      if (!activity) throw new NotFoundException();
      const prior = await tx.submission.findUnique({
        where: { userId_requestKey: { userId, requestKey: input.requestKey } },
      });
      if (prior) {
        if (
          prior.activityId !== activityId ||
          prior.sourceCode !== String(input.option) ||
          prior.contentVersionSnapshot !== input.contentVersion
        )
          throw new ConflictException('Chave de envio já utilizada.');
        return { id: prior.id, status: prior.status };
      }
      if (
        activityContentVersion(
          activity.versionSecret,
          activity.id,
          activity.title,
          activity.content,
          activity.gradingRevision,
          activity.starterCode,
          [],
          activity,
        ) !== input.contentVersion
      )
        throw new ConflictException('A atividade foi alterada.');
      if (
        input.option >= activity.choiceOptions.length ||
        activity.correctOption === null
      )
        throw new BadRequestException('Alternativa inválida.');
      const accepted = input.option === activity.correctOption;
      const attempt = await tx.submission.create({
        data: {
          userId,
          activityId,
          requestKey: input.requestKey,
          sourceCode: String(input.option),
          status: accepted ? 'ACCEPTED' : 'WRONG_ANSWER',
          activityTitle: activity.title,
          trackTitle: activity.track.title,
          activityContentSnapshot: activity.content,
          contentVersionSnapshot: input.contentVersion,
          choiceOptionsSnapshot: activity.choiceOptions,
        },
      });
      if (accepted)
        await tx.activityCompletion.createMany({
          data: [
            {
              userId,
              activityId,
              submissionId: attempt.id,
              activityTitle: activity.title,
              trackTitle: activity.track.title,
              xp: XP_PER_ACTIVITY,
              points: POINTS_PER_ACTIVITY,
            },
          ],
          skipDuplicates: true,
        });
      if (accepted) {
        await recordDailyActivity(
          tx,
          this.access,
          userId,
          activityId,
          'MULTIPLE_CHOICE',
        );
        await awardAchievements(tx, userId);
      }
      return { id: attempt.id, status: attempt.status };
    });
  }
}
