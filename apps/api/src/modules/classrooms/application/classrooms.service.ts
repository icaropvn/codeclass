import {
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { validateTimeZone } from '../../../platform/time-zone';
import { PlansService } from '../../plans/application/plans.service';
import { newToken, tokenHash } from '../../auth/application/credentials';
import { MailService } from '../../auth/infrastructure/mail.service';

@Injectable()
export class ClassroomsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PlansService) private readonly plans: PlansService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  async list(userId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        if (!(await this.plans.status(userId, tx)).active)
          throw new ForbiddenException('Plano Acadêmico ativo necessário.');
        return tx.classroom.findMany({
          where: { mentorId: userId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true, name: true, createdAt: true, archivedAt: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async rename(userId: string, classroomId: string, name: string) {
    return this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ academicTestActive: boolean }>>`
        SELECT "academicTestActive" FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
      `;
      if (!users.length || !(await this.plans.status(userId, tx)).active)
        throw new ForbiddenException('Plano Acadêmico ativo necessário.');
      const updated = await tx.classroom.updateMany({
        where: { id: classroomId, mentorId: userId, archivedAt: null },
        data: { name: name.trim() },
      });
      if (!updated.count) throw new NotFoundException('Turma não encontrada.');
      return tx.classroom.findUniqueOrThrow({
        where: { id: classroomId },
        select: { id: true, name: true, createdAt: true, archivedAt: true },
      });
    });
  }

  async setArchived(userId: string, classroomId: string, archived: boolean) {
    return this.prisma.$transaction(
      async (tx) => {
        const users = await tx.$queryRaw<
          Array<{ academicTestActive: boolean }>
        >`
        SELECT "academicTestActive" FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
      `;
        if (!users.length || !(await this.plans.status(userId, tx)).active)
          throw new ForbiddenException('Plano Acadêmico ativo necessário.');
        const classroom = await tx.classroom.findFirst({
          where: { id: classroomId, mentorId: userId },
          select: { id: true, name: true, createdAt: true, archivedAt: true },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        if (Boolean(classroom.archivedAt) === archived) return classroom;
        if (archived) {
          const times = await tx.$queryRaw<
            Array<{ archivedAt: Date }>
          >`SELECT CURRENT_TIMESTAMP AT TIME ZONE 'UTC' AS "archivedAt"`;
          const archivedAt = times[0].archivedAt;
          await tx.$executeRaw`
          UPDATE "ClassroomAssignment" ca SET "archivedActivityTitle" = a.title, "archivedTrackTitle" = t.title
          FROM "Activity" a JOIN "LearningTrack" t ON t.id = a."trackId"
          WHERE ca."activityId" = a.id AND ca."classroomId" = ${classroomId}::uuid
        `;
          await tx.$executeRaw`
          INSERT INTO "ClassroomArchivedCompletion" ("assignmentId", "userId", "completedAt", "xp", "activeTimeMs")
          SELECT ca.id, m."userId", c."completedAt", c.xp, c."activeTimeMs" FROM "ClassroomAssignment" ca
          JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId"
          JOIN "ActivityCompletion" c ON c."activityId" = ca."activityId" AND c."userId" = m."userId"
          WHERE ca."classroomId" = ${classroomId}::uuid AND c."completedAt" <= ${archivedAt}
        `;
          await tx.$executeRaw`
          INSERT INTO "ClassroomArchivedAttempt" ("assignmentId", "userId", "submissionId", status, "createdAt")
          SELECT ca.id, m."userId", s.id, s.status, s."createdAt" FROM "ClassroomAssignment" ca
          JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId"
          JOIN "Submission" s ON s."rewardEligible" = true AND s."activityId" = ca."activityId" AND s."userId" = m."userId"
          WHERE ca."classroomId" = ${classroomId}::uuid
            AND s."createdAt" > GREATEST(ca."createdAt", m."joinedAt") AND s."createdAt" <= ${archivedAt}
        `;
          return tx.classroom.update({
            where: { id: classroomId },
            data: { archivedAt, archivedXpCaptured: true },
            select: { id: true, name: true, createdAt: true, archivedAt: true },
          });
        }
        await tx.classroomArchivedAttempt.deleteMany({
          where: { assignment: { classroomId } },
        });
        await tx.classroomArchivedCompletion.deleteMany({
          where: { assignment: { classroomId } },
        });
        await tx.classroomAssignment.updateMany({
          where: { classroomId },
          data: { archivedActivityTitle: null, archivedTrackTitle: null },
        });
        return tx.classroom.update({
          where: { id: classroomId },
          data: { archivedAt: null, archivedXpCaptured: false },
          select: { id: true, name: true, createdAt: true, archivedAt: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async remove(userId: string, classroomId: string) {
    await this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ academicTestActive: boolean }>>`
        SELECT "academicTestActive" FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
      `;
      if (!users.length || !(await this.plans.status(userId, tx)).active)
        throw new ForbiddenException('Plano Acadêmico ativo necessário.');
      const deleted = await tx.classroom.deleteMany({
        where: { id: classroomId, mentorId: userId },
      });
      if (!deleted.count) throw new NotFoundException('Turma não encontrada.');
    });
    return { message: 'Turma excluída.' };
  }

  async invite(
    userId: string,
    classroomId: string,
    recipient: { email: string } | { code: string },
  ) {
    const token = newToken();
    const hash = tokenHash(token);
    const { name, email } = await this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ academicTestActive: boolean }>>`
        SELECT "academicTestActive" FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
      `;
      if (!users.length || !(await this.plans.status(userId, tx)).active)
        throw new ForbiddenException('Plano Acadêmico ativo necessário.');
      const owned = await tx.classroom.findFirst({
        where: { id: classroomId, mentorId: userId },
        select: { name: true, archivedAt: true },
      });
      if (!owned) throw new NotFoundException('Turma não encontrada.');
      if (owned.archivedAt) throw new ConflictException('Turma arquivada.');
      const email =
        'email' in recipient
          ? recipient.email
          : (
              await tx.user.findUnique({
                where: {
                  inviteCode: recipient.code,
                  emailVerifiedAt: { not: null },
                },
                select: { email: true },
              })
            )?.email;
      if (!email)
        throw new NotFoundException('Código de convite não encontrado.');
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await tx.classroomInvitation.upsert({
        where: { classroomId_email: { classroomId, email } },
        create: { classroomId, email, tokenHash: hash, expiresAt },
        update: { tokenHash: hash, expiresAt, createdAt: new Date() },
      });
      return { name: owned.name, email };
    });
    if (!(await this.mail.sendClassroomInvitation(email, token, name))) {
      await this.prisma.classroomInvitation.deleteMany({
        where: { tokenHash: hash },
      });
      throw new ServiceUnavailableException(
        'Não foi possível enviar o convite. Tente novamente.',
      );
    }
    return { message: 'Convite enviado.' };
  }

  async enrolled(userId: string) {
    const memberships = await this.prisma.classroomMember.findMany({
      where: { userId },
      orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }],
      select: {
        classroom: {
          select: { id: true, name: true, createdAt: true, archivedAt: true },
        },
      },
    });
    return memberships.map((item) => item.classroom);
  }

  async members(userId: string, classroomId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        if (!(await this.plans.status(userId, tx)).active)
          throw new ForbiddenException('Plano Acadêmico ativo necessário.');
        const classroom = await tx.classroom.findFirst({
          where: { id: classroomId, mentorId: userId },
          select: {
            members: {
              orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
              select: {
                user: { select: { id: true, name: true, email: true } },
                joinedAt: true,
              },
            },
          },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        return classroom.members.map(({ user, joinedAt }) => ({
          ...user,
          joinedAt,
        }));
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async removeMember(mentorId: string, classroomId: string, studentId: string) {
    await this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ academicTestActive: boolean }>>`
        SELECT "academicTestActive" FROM "User" WHERE id = ${mentorId}::uuid FOR UPDATE
      `;
      if (!users.length || !(await this.plans.status(mentorId, tx)).active)
        throw new ForbiddenException('Plano Acadêmico ativo necessário.');
      const classroom = await tx.classroom.findFirst({
        where: { id: classroomId, mentorId },
        select: { id: true, archivedAt: true },
      });
      if (!classroom) throw new NotFoundException('Turma não encontrada.');
      if (classroom.archivedAt) throw new ConflictException('Turma arquivada.');
      const membership = await tx.classroomMember.findUnique({
        where: { classroomId_userId: { classroomId, userId: studentId } },
        select: { user: { select: { email: true } } },
      });
      if (!membership) throw new NotFoundException('Aluno não encontrado.');
      await tx.classroomMember.delete({
        where: { classroomId_userId: { classroomId, userId: studentId } },
      });
      await tx.classroomInvitation.deleteMany({
        where: { classroomId, email: membership.user.email },
      });
    });
    return { message: 'Aluno removido da turma.' };
  }

  async assignments(userId: string, classroomId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: {
            id: classroomId,
            OR: [{ mentorId: userId }, { members: { some: { userId } } }],
          },
          select: {
            mentorId: true,
            members: { where: { userId }, select: { id: true } },
          },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        if (
          classroom.mentorId === userId &&
          classroom.members.length === 0 &&
          !(await this.plans.status(userId, tx)).active
        )
          throw new ForbiddenException('Plano Acadêmico ativo necessário.');
        return this.assignmentRows(tx, userId, classroomId);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async performance(mentorId: string, classroomId: string, studentId: string) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: {
            id: classroomId,
            mentorId,
            members: { some: { userId: studentId } },
          },
          select: { id: true },
        });
        if (!classroom)
          throw new NotFoundException('Aluno ou turma não encontrado.');
        return this.assignmentRows(tx, studentId, classroomId);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async studentTrackAccuracy(
    mentorId: string,
    classroomId: string,
    studentId: string,
  ) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: {
            id: classroomId,
            mentorId,
            members: { some: { userId: studentId } },
          },
          select: { archivedAt: true },
        });
        if (!classroom)
          throw new NotFoundException('Aluno ou turma não encontrado.');
        type Row = {
          trackId: string;
          trackTitle: string;
          trackPublished: boolean;
          hasVisibleActivity: boolean;
          attempts: number;
          correct: number;
        };
        const rows = classroom.archivedAt
          ? await tx.$queryRaw<Row[]>`
              SELECT t.id AS "trackId", COALESCE(ca."archivedTrackTitle", t.title) AS "trackTitle",
                t.published AS "trackPublished", bool_or(a.published) AS "hasVisibleActivity",
                count(*)::int AS attempts, count(*) FILTER (WHERE aa.status = 'ACCEPTED')::int AS correct
              FROM "ClassroomArchivedAttempt" aa
              JOIN "ClassroomAssignment" ca ON ca.id = aa."assignmentId"
              JOIN "Activity" a ON a.id = ca."activityId"
              JOIN "LearningTrack" t ON t.id = a."trackId"
              WHERE ca."classroomId" = ${classroomId}::uuid AND aa."userId" = ${studentId}::uuid
                AND aa.status IN ('ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT')
              GROUP BY t.id, t.title, ca."archivedTrackTitle"
              ORDER BY "trackTitle", t.id
            `
          : await tx.$queryRaw<Row[]>`
              SELECT t.id AS "trackId", t.title AS "trackTitle", t.published AS "trackPublished",
                bool_or(a.published) AS "hasVisibleActivity", count(*)::int AS attempts,
                count(*) FILTER (WHERE s.status = 'ACCEPTED')::int AS correct
              FROM "ClassroomMember" m
              JOIN "ClassroomAssignment" ca ON ca."classroomId" = m."classroomId"
              JOIN "Activity" a ON a.id = ca."activityId"
              JOIN "LearningTrack" t ON t.id = a."trackId"
              JOIN "Submission" s ON s."rewardEligible" = true AND s."userId" = m."userId" AND s."activityId" = ca."activityId"
              WHERE m."classroomId" = ${classroomId}::uuid AND m."userId" = ${studentId}::uuid
                AND s."createdAt" > GREATEST(m."joinedAt", ca."createdAt")
                AND s.status IN ('ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT')
              GROUP BY t.id
              ORDER BY t.title, t.id
            `;
        return rows.map((row) => ({
          trackId:
            !classroom.archivedAt &&
            row.trackPublished &&
            row.hasVisibleActivity
              ? row.trackId
              : null,
          trackTitle: row.trackTitle,
          attempts: row.attempts,
          correct: row.correct,
          accuracyPercent: Math.round((row.correct / row.attempts) * 1000) / 10,
        }));
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async collective(mentorId: string, classroomId: string) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: { id: classroomId, mentorId },
          select: {
            archivedAt: true,
            members: { select: { userId: true } },
            assignments: {
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                activityId: true,
                archivedActivityTitle: true,
                archivedTrackTitle: true,
                activity: {
                  select: { title: true, track: { select: { title: true } } },
                },
              },
            },
          },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        const counts = classroom.archivedAt
          ? []
          : await tx.activityCompletion.groupBy({
              by: ['activityId'],
              where: {
                activityId: {
                  in: classroom.assignments.map((item) => item.activityId),
                },
                userId: { in: classroom.members.map((item) => item.userId) },
              },
              _count: { _all: true },
            });
        const byActivity = new Map(
          counts.map((item) => [item.activityId, item._count._all]),
        );
        const archivedCounts = classroom.archivedAt
          ? await tx.classroomArchivedCompletion.groupBy({
              by: ['assignmentId'],
              where: {
                assignmentId: {
                  in: classroom.assignments.map((item) => item.id),
                },
              },
              _count: { _all: true },
            })
          : [];
        const byAssignment = new Map(
          archivedCounts.map((item) => [item.assignmentId, item._count._all]),
        );
        return classroom.assignments.map((item) => {
          const completedCount = classroom.archivedAt
            ? (byAssignment.get(item.id) ?? 0)
            : (byActivity.get(item.activityId) ?? 0);
          const studentCount = classroom.members.length;
          return {
            id: item.id,
            activityTitle: classroom.archivedAt
              ? (item.archivedActivityTitle ?? item.activity.title)
              : item.activity.title,
            trackTitle: classroom.archivedAt
              ? (item.archivedTrackTitle ?? item.activity.track.title)
              : item.activity.track.title,
            completedCount,
            studentCount,
            completionPercent: studentCount
              ? Math.round((completedCount / studentCount) * 1000) / 10
              : null,
          };
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async accuracy(mentorId: string, classroomId: string) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: { id: classroomId, mentorId },
          select: { archivedAt: true },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        const rows = classroom.archivedAt
          ? await tx.$queryRaw<
              Array<{ studentCount: number; average: number | null }>
            >`
              SELECT count(*)::int AS "studentCount", avg(rate)::float8 AS average FROM (
                SELECT aa."userId", count(*) FILTER (WHERE aa.status = 'ACCEPTED')::float8 / count(*) AS rate
                FROM "ClassroomArchivedAttempt" aa
                JOIN "ClassroomAssignment" ca ON ca.id = aa."assignmentId"
                JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId" AND m."userId" = aa."userId"
                WHERE ca."classroomId" = ${classroomId}::uuid
                  AND aa.status IN ('ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT')
                GROUP BY aa."userId"
              ) rates
            `
          : await tx.$queryRaw<
              Array<{ studentCount: number; average: number | null }>
            >`
              SELECT count(*)::int AS "studentCount", avg(rate)::float8 AS average FROM (
                SELECT m."userId", count(*) FILTER (WHERE s.status = 'ACCEPTED')::float8 / count(*) AS rate
                FROM "ClassroomMember" m
                JOIN "ClassroomAssignment" ca ON ca."classroomId" = m."classroomId"
                JOIN "Submission" s ON s."rewardEligible" = true AND s."userId" = m."userId" AND s."activityId" = ca."activityId"
                WHERE m."classroomId" = ${classroomId}::uuid
                  AND s."createdAt" > GREATEST(m."joinedAt", ca."createdAt")
                  AND s.status IN ('ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT')
                GROUP BY m."userId"
              ) rates
            `;
        const { studentCount, average } = rows[0];
        return {
          studentCount,
          accuracyPercent:
            average === null ? null : Math.round(average * 1000) / 10,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async activityResults(mentorId: string, classroomId: string) {
    return this.activityResultsFor(mentorId, classroomId);
  }

  async studentActivityResults(
    mentorId: string,
    classroomId: string,
    studentId: string,
  ) {
    const rows = await this.activityResultsFor(
      mentorId,
      classroomId,
      studentId,
    );
    return rows.map((row) => ({
      assignmentId: row.assignmentId,
      activityTitle: row.activityTitle,
      trackTitle: row.trackTitle,
      attemptCount: row.attemptCount,
      acceptedCount: row.acceptedCount,
      wrongAnswerCount: row.wrongAnswerCount,
      compilationErrorCount: row.compilationErrorCount,
      runtimeErrorCount: row.runtimeErrorCount,
      timeLimitCount: row.timeLimitCount,
      errorRatePercent: row.errorRatePercent,
      insufficientSample: row.insufficientSample,
    }));
  }

  private async activityResultsFor(
    mentorId: string,
    classroomId: string,
    studentId?: string,
  ) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: {
            id: classroomId,
            mentorId,
            ...(studentId ? { members: { some: { userId: studentId } } } : {}),
          },
          select: {
            archivedAt: true,
            assignments: {
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                archivedActivityTitle: true,
                archivedTrackTitle: true,
                activity: {
                  select: { title: true, track: { select: { title: true } } },
                },
              },
            },
          },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');

        const studentFilter = studentId
          ? Prisma.sql`AND m."userId" = ${studentId}::uuid`
          : Prisma.empty;
        const attempts = classroom.archivedAt
          ? Prisma.sql`
              SELECT aa."assignmentId", aa."userId", aa.status
              FROM "ClassroomArchivedAttempt" aa
              JOIN "ClassroomAssignment" ca ON ca.id = aa."assignmentId"
              JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId" AND m."userId" = aa."userId"
              WHERE ca."classroomId" = ${classroomId}::uuid
                ${studentFilter}
            `
          : Prisma.sql`
              SELECT ca.id AS "assignmentId", m."userId", s.status
              FROM "ClassroomAssignment" ca
              JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId"
              JOIN "Submission" s ON s."rewardEligible" = true AND s."activityId" = ca."activityId" AND s."userId" = m."userId"
              WHERE ca."classroomId" = ${classroomId}::uuid
                AND s."createdAt" > GREATEST(ca."createdAt", m."joinedAt")
                ${studentFilter}
            `;
        type Row = {
          assignmentId: string;
          studentCount: number;
          attemptCount: number;
          acceptedCount: number;
          wrongAnswerCount: number;
          compilationErrorCount: number;
          runtimeErrorCount: number;
          timeLimitCount: number;
        };
        const rows = await tx.$queryRaw<Row[]>`
          SELECT "assignmentId", count(DISTINCT "userId")::int AS "studentCount",
            count(*)::int AS "attemptCount",
            count(*) FILTER (WHERE status = 'ACCEPTED')::int AS "acceptedCount",
            count(*) FILTER (WHERE status = 'WRONG_ANSWER')::int AS "wrongAnswerCount",
            count(*) FILTER (WHERE status = 'COMPILATION_ERROR')::int AS "compilationErrorCount",
            count(*) FILTER (WHERE status = 'RUNTIME_ERROR')::int AS "runtimeErrorCount",
            count(*) FILTER (WHERE status = 'TIME_LIMIT')::int AS "timeLimitCount"
          FROM (${attempts}) results
          WHERE status IN ('ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT')
          GROUP BY "assignmentId"
        `;
        const byAssignment = new Map(
          rows.map((row) => [row.assignmentId, row]),
        );
        return classroom.assignments.map((assignment) => {
          const row = byAssignment.get(assignment.id);
          const studentCount = row?.studentCount ?? 0;
          const attemptCount = row?.attemptCount ?? 0;
          const acceptedCount = row?.acceptedCount ?? 0;
          return {
            assignmentId: assignment.id,
            activityTitle: classroom.archivedAt
              ? (assignment.archivedActivityTitle ?? assignment.activity.title)
              : assignment.activity.title,
            trackTitle: classroom.archivedAt
              ? (assignment.archivedTrackTitle ??
                assignment.activity.track.title)
              : assignment.activity.track.title,
            studentCount,
            attemptCount,
            acceptedCount,
            wrongAnswerCount: row?.wrongAnswerCount ?? 0,
            compilationErrorCount: row?.compilationErrorCount ?? 0,
            runtimeErrorCount: row?.runtimeErrorCount ?? 0,
            timeLimitCount: row?.timeLimitCount ?? 0,
            errorRatePercent: attemptCount
              ? Math.round(
                  ((attemptCount - acceptedCount) / attemptCount) * 1000,
                ) / 10
              : null,
            insufficientSample:
              attemptCount < 10 || (!studentId && studentCount < 5),
          };
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async studentActiveTime(
    mentorId: string,
    classroomId: string,
    studentId: string,
  ) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: {
            id: classroomId,
            mentorId,
            members: { some: { userId: studentId } },
          },
          select: { archivedAt: true },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        const rows = classroom.archivedAt
          ? await tx.$queryRaw<
              Array<{ average: number | null; count: number }>
            >`
            SELECT avg(ac."activeTimeMs")::float8 AS average, count(ac."activeTimeMs")::int AS count
            FROM "ClassroomArchivedCompletion" ac
            JOIN "ClassroomAssignment" ca ON ca.id = ac."assignmentId"
            WHERE ca."classroomId" = ${classroomId}::uuid AND ac."userId" = ${studentId}::uuid`
          : await tx.$queryRaw<
              Array<{ average: number | null; count: number }>
            >`
            SELECT avg(c."activeTimeMs")::float8 AS average, count(c."activeTimeMs")::int AS count
            FROM "ClassroomAssignment" ca
            JOIN "ActivityCompletion" c ON c."activityId" = ca."activityId"
            WHERE ca."classroomId" = ${classroomId}::uuid AND c."userId" = ${studentId}::uuid`;
        return {
          averageActiveTimeMs:
            rows[0].average === null ? null : Math.round(rows[0].average),
          timedActivityCount: rows[0].count,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async assignedActivityXp(mentorId: string, classroomId: string) {
    return this.assignedActivityXpFor(mentorId, classroomId);
  }

  async studentAssignedActivityXp(
    mentorId: string,
    classroomId: string,
    studentId: string,
  ) {
    const { assignedActivityXp } = await this.assignedActivityXpFor(
      mentorId,
      classroomId,
      studentId,
    );
    return { assignedActivityXp };
  }

  private async assignedActivityXpFor(
    mentorId: string,
    classroomId: string,
    studentId?: string,
  ) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: {
            id: classroomId,
            mentorId,
            ...(studentId ? { members: { some: { userId: studentId } } } : {}),
          },
          select: {
            archivedAt: true,
            archivedXpCaptured: true,
            _count: { select: { members: true } },
          },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        const studentCount = classroom._count.members;
        if (classroom.archivedAt && !classroom.archivedXpCaptured)
          return { studentCount, assignedActivityXp: null };
        const studentFilter = studentId
          ? Prisma.sql`AND m."userId" = ${studentId}::uuid`
          : Prisma.empty;
        const rows = classroom.archivedAt
          ? await tx.$queryRaw<Array<{ total: bigint; missingCount: number }>>`
              SELECT COALESCE(sum(ac.xp), 0)::bigint AS total,
                count(*) FILTER (WHERE ac.xp IS NULL)::int AS "missingCount"
              FROM "ClassroomArchivedCompletion" ac
              JOIN "ClassroomAssignment" ca ON ca.id = ac."assignmentId"
              JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId" AND m."userId" = ac."userId"
              WHERE ca."classroomId" = ${classroomId}::uuid
                ${studentFilter}
            `
          : await tx.$queryRaw<Array<{ total: bigint; missingCount: number }>>`
              SELECT COALESCE(sum(c.xp), 0)::bigint AS total, 0::int AS "missingCount"
              FROM "ClassroomAssignment" ca
              JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId"
              JOIN "ActivityCompletion" c ON c."activityId" = ca."activityId" AND c."userId" = m."userId"
              WHERE ca."classroomId" = ${classroomId}::uuid
                ${studentFilter}
            `;
        const { total, missingCount } = rows[0];
        if (missingCount) return { studentCount, assignedActivityXp: null };
        const xp = Number(total);
        if (!Number.isSafeInteger(xp))
          throw new ServiceUnavailableException('Total de XP indisponível.');
        return { studentCount, assignedActivityXp: xp };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async weeklyProgress(
    mentorId: string,
    classroomId: string,
    timeZone: string,
  ) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const classroom = await tx.classroom.findFirst({
          where: { id: classroomId, mentorId },
          select: { archivedAt: true, _count: { select: { members: true } } },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        await validateTimeZone(tx, timeZone);
        const completions = classroom.archivedAt
          ? Prisma.sql`
              SELECT ca."createdAt" AS "assignedAt", ac."completedAt"
              FROM "ClassroomArchivedCompletion" ac
              JOIN "ClassroomAssignment" ca ON ca.id = ac."assignmentId"
              JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId" AND m."userId" = ac."userId"
              WHERE ca."classroomId" = ${classroomId}::uuid
            `
          : Prisma.sql`
              SELECT ca."createdAt" AS "assignedAt", c."completedAt"
              FROM "ClassroomAssignment" ca
              JOIN "ClassroomMember" m ON m."classroomId" = ca."classroomId"
              JOIN "ActivityCompletion" c ON c."activityId" = ca."activityId" AND c."userId" = m."userId"
              WHERE ca."classroomId" = ${classroomId}::uuid
            `;
        const rows = await tx.$queryRaw<
          Array<{ weekStart: string | null; completionCount: number }>
        >`
          SELECT "weekStart", count(*)::int AS "completionCount"
          FROM (
            SELECT CASE WHEN "completedAt" < "assignedAt" THEN NULL
              ELSE to_char(date_trunc('week', "completedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone}), 'YYYY-MM-DD')
              END AS "weekStart"
            FROM (${completions}) completions
          ) grouped
          GROUP BY "weekStart" ORDER BY "weekStart" ASC NULLS FIRST
        `;
        return {
          studentCount: classroom._count.members,
          baselineCount:
            rows.find((row) => row.weekStart === null)?.completionCount ?? 0,
          weeks: rows.flatMap((row) =>
            row.weekStart === null
              ? []
              : [
                  {
                    weekStart: row.weekStart,
                    completionCount: row.completionCount,
                  },
                ],
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async attempts(
    mentorId: string,
    classroomId: string,
    studentId: string,
    assignmentId: string,
    cursor?: string,
  ) {
    if (!(await this.plans.status(mentorId)).active)
      throw new ForbiddenException('Plano Acadêmico ativo necessário.');
    return this.prisma.$transaction(
      async (tx) => {
        const assignment = await tx.classroomAssignment.findFirst({
          where: {
            id: assignmentId,
            classroomId,
            classroom: { mentorId, members: { some: { userId: studentId } } },
          },
          select: {
            activityId: true,
            createdAt: true,
            classroom: {
              select: {
                archivedAt: true,
                members: {
                  where: { userId: studentId },
                  select: { joinedAt: true },
                },
              },
            },
          },
        });
        if (!assignment)
          throw new NotFoundException('Atribuição ou aluno não encontrado.');
        const membership = assignment.classroom.members[0];
        if (!membership)
          throw new NotFoundException('Atribuição ou aluno não encontrado.');
        if (assignment.classroom.archivedAt) {
          const base = { assignmentId, userId: studentId };
          let after: Prisma.ClassroomArchivedAttemptWhereInput = {};
          if (cursor) {
            const boundary = await tx.classroomArchivedAttempt.findFirst({
              where: { ...base, submissionId: cursor },
              select: { submissionId: true, createdAt: true },
            });
            if (!boundary)
              throw new BadRequestException('Cursor de tentativas inválido.');
            after = {
              OR: [
                { createdAt: { lt: boundary.createdAt } },
                {
                  createdAt: boundary.createdAt,
                  submissionId: { lt: boundary.submissionId },
                },
              ],
            };
          }
          const rows = await tx.classroomArchivedAttempt.findMany({
            where: { ...base, ...after },
            orderBy: [{ createdAt: 'desc' }, { submissionId: 'desc' }],
            take: 21,
            select: { submissionId: true, status: true, createdAt: true },
          });
          const items = rows.slice(0, 20).map((item) => ({
            id: item.submissionId,
            status: item.status,
            createdAt: item.createdAt,
          }));
          return {
            items,
            nextCursor: rows.length > 20 ? items[items.length - 1].id : null,
          };
        }
        const since = new Date(
          Math.max(
            assignment.createdAt.getTime(),
            membership.joinedAt.getTime(),
          ),
        );
        const base = {
          userId: studentId,
          activityId: assignment.activityId,
          createdAt: { gt: since },
        };
        let after: Prisma.SubmissionWhereInput = {};
        if (cursor) {
          const boundary = await tx.submission.findFirst({
            where: { ...base, id: cursor },
            select: { id: true, createdAt: true },
          });
          if (!boundary)
            throw new BadRequestException('Cursor de tentativas inválido.');
          after = {
            OR: [
              { createdAt: { lt: boundary.createdAt } },
              { createdAt: boundary.createdAt, id: { lt: boundary.id } },
            ],
          };
        }
        const rows = await tx.submission.findMany({
          where: {
            rewardEligible: true,
            ...base,
            ...after,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 21,
          select: { id: true, status: true, createdAt: true },
        });
        const items = rows.slice(0, 20);
        return {
          items,
          nextCursor: rows.length > 20 ? items[items.length - 1].id : null,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async assignmentRows(
    tx: Prisma.TransactionClient,
    userId: string,
    classroomId: string,
  ) {
    const assignments = await tx.classroomAssignment.findMany({
      where: { classroomId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        dueAt: true,
        archivedActivityTitle: true,
        archivedTrackTitle: true,
        classroom: { select: { archivedAt: true } },
        archivedCompletions: {
          where: { userId },
          select: { completedAt: true },
          take: 1,
        },
        activity: {
          select: {
            id: true,
            trackId: true,
            title: true,
            published: true,
            track: { select: { title: true, published: true } },
            completions: {
              where: { userId },
              select: { completedAt: true },
              take: 1,
            },
          },
        },
      },
    });
    return assignments.map(
      ({
        id,
        dueAt,
        activity,
        classroom,
        archivedCompletions,
        archivedActivityTitle,
        archivedTrackTitle,
      }) => {
        const completedAt =
          (classroom.archivedAt
            ? archivedCompletions[0]?.completedAt
            : activity.completions[0]?.completedAt) ?? null;
        const accessible =
          !classroom.archivedAt &&
          activity.published &&
          activity.track.published;
        return {
          id,
          dueAt,
          completedAt,
          late: Boolean(completedAt && dueAt && completedAt > dueAt),
          activityTitle: classroom.archivedAt
            ? (archivedActivityTitle ?? activity.title)
            : activity.title,
          trackTitle: classroom.archivedAt
            ? (archivedTrackTitle ?? activity.track.title)
            : activity.track.title,
          activityId: accessible ? activity.id : null,
          trackId: accessible ? activity.trackId : null,
        };
      },
    );
  }

  async assign(
    userId: string,
    classroomId: string,
    activityId: string,
    dueAt?: string | null,
  ) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const users = await tx.$queryRaw<
          Array<{ academicTestActive: boolean }>
        >`
          SELECT "academicTestActive" FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
        `;
        if (!users.length || !(await this.plans.status(userId, tx)).active)
          throw new ForbiddenException('Plano Acadêmico ativo necessário.');
        const classroom = await tx.classroom.findFirst({
          where: { id: classroomId, mentorId: userId },
          select: { id: true, archivedAt: true },
        });
        if (!classroom) throw new NotFoundException('Turma não encontrada.');
        if (classroom.archivedAt)
          throw new ConflictException('Turma arquivada.');
        const activity = await tx.activity.findFirst({
          where: {
            id: activityId,
            published: true,
            track: { published: true },
          },
          select: { id: true },
        });
        if (!activity) throw new NotFoundException('Atividade não encontrada.');
        await tx.classroomAssignment.create({
          data: {
            classroomId,
            activityId,
            dueAt: dueAt ? new Date(dueAt) : null,
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException(
          'Atividade já atribuída; o prazo anterior foi mantido.',
        );
      throw error;
    }
    return { message: 'Atividade atribuída.' };
  }

  async accept(userId: string, email: string, token: string) {
    const hash = tokenHash(token);
    return this.prisma.$transaction(async (tx) => {
      const invitation = await tx.classroomInvitation.findUnique({
        where: { tokenHash: hash },
        select: {
          email: true,
          expiresAt: true,
          classroom: {
            select: {
              id: true,
              mentorId: true,
              name: true,
              createdAt: true,
              archivedAt: true,
            },
          },
        },
      });
      if (
        !invitation ||
        invitation.email !== email ||
        invitation.expiresAt <= new Date()
      )
        throw new BadRequestException('Convite inválido ou expirado.');
      const mentors = await tx.$queryRaw<
        Array<{ academicTestActive: boolean }>
      >`
        SELECT "academicTestActive" FROM "User" WHERE id = ${invitation.classroom.mentorId}::uuid FOR UPDATE
      `;
      if (
        !mentors.length ||
        !(await this.plans.status(invitation.classroom.mentorId, tx)).active
      )
        throw new ForbiddenException(
          'O convite aguarda a reativação do plano do mentor.',
        );
      const currentClassroom = await tx.classroom.findUnique({
        where: { id: invitation.classroom.id },
        select: { archivedAt: true },
      });
      if (!currentClassroom || currentClassroom.archivedAt)
        throw new ConflictException('Turma arquivada.');
      const deleted = await tx.classroomInvitation.deleteMany({
        where: { tokenHash: hash, email, expiresAt: { gt: new Date() } },
      });
      if (deleted.count !== 1)
        throw new BadRequestException('Convite inválido ou expirado.');
      await tx.classroomMember.upsert({
        where: {
          classroomId_userId: { classroomId: invitation.classroom.id, userId },
        },
        create: { classroomId: invitation.classroom.id, userId },
        update: {},
      });
      return {
        id: invitation.classroom.id,
        name: invitation.classroom.name,
        createdAt: invitation.classroom.createdAt,
        archivedAt: currentClassroom.archivedAt,
      };
    });
  }

  async create(userId: string, name: string) {
    return this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ academicTestActive: boolean }>>`
        SELECT "academicTestActive" FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
      `;
      if (!users.length || !(await this.plans.status(userId, tx)).active)
        throw new ForbiddenException('Plano Acadêmico ativo necessário.');
      return tx.classroom.create({
        data: { mentorId: userId, name: name.trim() },
        select: { id: true, name: true, createdAt: true, archivedAt: true },
      });
    });
  }
}
