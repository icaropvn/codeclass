import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { activityContentVersion } from '../../../platform/activity-content-version';
import type {
  CreateActivityDto,
  EditActivityDto,
  RestoreActivityVersionDto,
  SetActivityPublicationDto,
} from '../presentation/content-editor.dto';

type Case = { position: number; stdin: string; expectedOutput: string };
type Actor = { userId: string; sessionId: string };

@Injectable()
export class ContentEditorService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private validateChoice(
    kind: string,
    options: string[],
    answer: number | null,
    starter: string | null,
    cases?: unknown[],
  ) {
    if (kind === 'MULTIPLE_CHOICE') {
      if (
        options.length < 2 ||
        options.length > 10 ||
        new Set(options).size !== options.length ||
        answer === null ||
        answer < 0 ||
        answer >= options.length ||
        starter !== null ||
        cases !== undefined
      )
        throw new BadRequestException(
          'Informe alternativas distintas e uma resposta válida, sem código ou casos.',
        );
    } else if (options.length || answer !== null)
      throw new BadRequestException(
        'Alternativas exclusivas de múltipla escolha.',
      );
  }

  async list(actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorize(tx, actor);
      return tx.learningTrack.findMany({
        orderBy: { position: 'asc' },
        select: {
          id: true,
          title: true,
          published: true,
          activities: {
            orderBy: { position: 'asc' },
            select: {
              id: true,
              title: true,
              position: true,
              kind: true,
              published: true,
            },
          },
        },
      });
    });
  }

  async authorize(tx: Prisma.TransactionClient, actor: Actor) {
    const users = await tx.$queryRaw<
      Array<{
        contentAdmin: boolean;
        authVersion: number;
        emailVerifiedAt: Date | null;
      }>
    >`
      SELECT "contentAdmin", "authVersion", "emailVerifiedAt"
      FROM "User" WHERE id = ${actor.userId}::uuid FOR SHARE
    `;
    const sessions = await tx.$queryRaw<Array<{ authVersion: number }>>`
      SELECT "authVersion" FROM "AuthSession"
      WHERE id = ${actor.sessionId}::uuid AND "userId" = ${actor.userId}::uuid
        AND "expiresAt" > clock_timestamp() FOR SHARE
    `;
    if (
      !users[0]?.emailVerifiedAt ||
      !sessions[0] ||
      sessions[0].authVersion !== users[0].authVersion
    )
      throw new UnauthorizedException('Sessão inválida.');
    if (!users[0].contentAdmin)
      throw new ForbiddenException('Administrador de conteúdo necessário.');
  }

  private async current(tx: Prisma.TransactionClient, activityId: string) {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Activity" WHERE id = ${activityId}::uuid FOR UPDATE
    `;
    if (!locked.length)
      throw new NotFoundException('Atividade não encontrada.');
    const activity = await tx.activity.findUniqueOrThrow({
      where: { id: activityId },
      select: {
        id: true,
        title: true,
        content: true,
        starterCode: true,
        choiceOptions: true,
        correctOption: true,
        kind: true,
        published: true,
        gradingRevision: true,
        versionSecret: true,
      },
    });
    const cases =
      activity.gradingRevision === null
        ? []
        : await tx.activityTestCase.findMany({
            where: { activityId, revision: activity.gradingRevision },
            orderBy: { position: 'asc' },
            select: { position: true, stdin: true, expectedOutput: true },
          });
    return {
      activity,
      cases,
      version: activityContentVersion(
        activity.versionSecret,
        activity.id,
        activity.title,
        activity.content,
        activity.gradingRevision,
        activity.starterCode,
        cases,
        activity,
      ),
    };
  }

  private async preserveCurrent(
    tx: Prisma.TransactionClient,
    current: Awaited<ReturnType<ContentEditorService['current']>>,
  ) {
    const { activity, cases, version } = current;
    const previous = await tx.activityVersion.findFirst({
      where: { activityId: activity.id },
      orderBy: { number: 'desc' },
    });
    if (previous) {
      const storedCases = previous.testCases as Case[];
      if (
        !Array.isArray(storedCases) ||
        activityContentVersion(
          activity.versionSecret,
          activity.id,
          previous.title,
          previous.content,
          previous.gradingRevision,
          previous.starterCode,
          storedCases,
          previous,
        ) !== version
      )
        throw new ConflictException(
          'A atividade foi alterada fora do fluxo editorial.',
        );
      return previous.number;
    }
    await tx.activityVersion.create({
      data: {
        activityId: activity.id,
        number: 1,
        change: 'BASELINE',
        title: activity.title,
        content: activity.content,
        starterCode: activity.starterCode,
        gradingRevision: activity.gradingRevision,
        testCases: cases,
        choiceOptions: activity.choiceOptions,
        correctOption: activity.correctOption,
      },
    });
    return 1;
  }

  async create(actor: Actor, input: CreateActivityDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.authorize(tx, actor);
        const tracks = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "LearningTrack" WHERE id = ${input.trackId}::uuid FOR SHARE
        `;
        if (!tracks.length)
          throw new NotFoundException('Trilha não encontrada.');
        if (
          input.kind === 'THEORY' &&
          (input.starterCode !== null || input.testCases !== undefined)
        )
          throw new BadRequestException(
            'Atividade teórica não possui código inicial ou casos.',
          );
        this.validateChoice(
          input.kind,
          input.choiceOptions ?? [],
          input.correctOption ?? null,
          input.starterCode,
          input.testCases,
        );
        const cases =
          input.testCases?.map((item, index) => ({
            position: index + 1,
            stdin: item.stdin,
            expectedOutput: item.expectedOutput,
          })) ?? [];
        const gradingRevision = cases.length ? 1 : null;
        const activity = await tx.activity.create({
          data: {
            trackId: input.trackId,
            slug: input.slug,
            position: input.position,
            title: input.title,
            content: input.content,
            kind: input.kind,
            choiceOptions: input.choiceOptions ?? [],
            correctOption: input.correctOption ?? null,
            starterCode: input.starterCode,
            gradingRevision,
            published: false,
            testCases: {
              create: cases.map((item) => ({ ...item, revision: 1 })),
            },
          },
          select: { id: true, versionSecret: true },
        });
        const baseline = await tx.activityVersion.create({
          data: {
            activityId: activity.id,
            number: 1,
            change: 'BASELINE',
            title: input.title,
            content: input.content,
            starterCode: input.starterCode,
            gradingRevision,
            testCases: cases,
            choiceOptions: input.choiceOptions ?? [],
            correctOption: input.correctOption ?? null,
          },
        });
        return {
          id: activity.id,
          versionId: baseline.id,
          contentVersion: activityContentVersion(
            activity.versionSecret,
            activity.id,
            input.title,
            input.content,
            gradingRevision,
            input.starterCode,
            cases,
            {
              choiceOptions: input.choiceOptions ?? [],
              correctOption: input.correctOption ?? null,
            },
          ),
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException(
          'Já existe atividade com este identificador ou posição na trilha.',
        );
      throw error;
    }
  }

  async read(actor: Actor, activityId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorize(tx, actor);
      const { activity, version } = await this.current(tx, activityId);
      return {
        id: activity.id,
        title: activity.title,
        content: activity.content,
        starterCode: activity.starterCode,
        kind: activity.kind,
        choiceOptions: activity.choiceOptions,
        published: activity.published,
        contentVersion: version,
      };
    });
  }

  async history(actor: Actor, activityId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorize(tx, actor);
      await this.current(tx, activityId);
      return tx.activityVersion.findMany({
        where: { activityId },
        orderBy: { number: 'asc' },
        select: {
          id: true,
          number: true,
          change: true,
          title: true,
          content: true,
          starterCode: true,
          choiceOptions: true,
          createdAt: true,
        },
      });
    });
  }

  async setPublication(
    actor: Actor,
    activityId: string,
    input: SetActivityPublicationDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorize(tx, actor);
      const current = await this.current(tx, activityId);
      const { activity, cases, version } = current;
      if (input.expectedVersion !== version)
        throw new ConflictException('A atividade foi alterada.');
      if (input.expectedPublished !== activity.published)
        throw new ConflictException('O estado de publicação foi alterado.');
      this.validateChoice(
        activity.kind,
        activity.choiceOptions,
        activity.correctOption,
        activity.starterCode,
      );
      if (input.published && activity.kind === 'CODING' && cases.length === 0)
        throw new ConflictException(
          'Atividade de código precisa de casos de correção para publicação.',
        );
      if (input.published) await this.preserveCurrent(tx, current);
      await tx.activity.update({
        where: { id: activityId },
        data: { published: input.published },
      });
      return { id: activityId, published: input.published };
    });
  }

  async edit(
    actor: Actor,
    activityId: string,
    input: EditActivityDto,
    restoredCases?: Case[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const restoring = restoredCases !== undefined;
      await this.authorize(tx, actor);
      const current = await this.current(tx, activityId);
      const { activity, cases, version } = current;
      if (input.expectedVersion !== version)
        throw new ConflictException('A atividade foi alterada.');
      if (activity.kind === 'THEORY' && input.starterCode !== null)
        throw new BadRequestException(
          'Atividade teórica não possui código inicial.',
        );
      if (
        activity.kind === 'THEORY' &&
        input.testCases !== undefined &&
        !(restoring && input.testCases.length === 0)
      )
        throw new BadRequestException(
          'Atividade teórica não possui casos de correção.',
        );
      const choiceOptions = input.choiceOptions ?? activity.choiceOptions;
      const correctOption = input.correctOption ?? activity.correctOption;
      this.validateChoice(
        activity.kind,
        choiceOptions,
        correctOption,
        input.starterCode,
        restoring ? undefined : input.testCases,
      );
      const choiceChanged =
        JSON.stringify(choiceOptions) !==
          JSON.stringify(activity.choiceOptions) ||
        correctOption !== activity.correctOption;
      const nextCases =
        restoredCases ??
        input.testCases?.map((item, index) => ({
          position: index + 1,
          stdin: item.stdin,
          expectedOutput: item.expectedOutput,
        })) ??
        cases;
      const caseValues = (items: Case[]) =>
        items.map(({ position, stdin, expectedOutput }) => [
          position,
          stdin,
          expectedOutput,
        ]);
      const casesChanged =
        JSON.stringify(caseValues(nextCases)) !==
        JSON.stringify(caseValues(cases));
      const correctionChanged =
        casesChanged ||
        (restoring &&
          nextCases.length === 0 &&
          activity.gradingRevision !== null);
      if (
        input.change === 'EDITORIAL' &&
        (input.starterCode !== activity.starterCode ||
          correctionChanged ||
          choiceChanged)
      )
        throw new BadRequestException(
          'Alteração do código inicial ou dos casos é relevante.',
        );
      if (
        input.title === activity.title &&
        input.content === activity.content &&
        input.starterCode === activity.starterCode &&
        !correctionChanged &&
        !choiceChanged
      )
        throw new BadRequestException('Nenhuma alteração informada.');

      const previousNumber = await this.preserveCurrent(tx, current);
      let gradingRevision = activity.gradingRevision;
      if (correctionChanged) {
        if (nextCases.length === 0) {
          if (!restoring)
            throw new BadRequestException(
              'Informe ao menos um caso de correção.',
            );
          gradingRevision = null;
        } else {
          const max = await tx.activityTestCase.aggregate({
            where: { activityId },
            _max: { revision: true },
          });
          gradingRevision = (max._max.revision ?? 0) + 1;
          await tx.activityTestCase.createMany({
            data: nextCases.map((item) => ({
              ...item,
              activityId,
              revision: gradingRevision!,
            })),
          });
        }
      }
      await tx.activity.update({
        where: { id: activityId },
        data: {
          title: input.title,
          content: input.content,
          starterCode: input.starterCode,
          gradingRevision,
          choiceOptions,
          correctOption,
        },
      });
      const saved = await tx.activityVersion.create({
        data: {
          activityId,
          number: previousNumber + 1,
          change: input.change,
          title: input.title,
          content: input.content,
          starterCode: input.starterCode,
          gradingRevision,
          testCases: nextCases,
          choiceOptions,
          correctOption,
        },
      });
      return {
        id: saved.id,
        number: saved.number,
        contentVersion: activityContentVersion(
          activity.versionSecret,
          activity.id,
          input.title,
          input.content,
          gradingRevision,
          input.starterCode,
          nextCases,
          { choiceOptions, correctOption },
        ),
      };
    });
  }

  async restore(
    actor: Actor,
    activityId: string,
    versionId: string,
    input: RestoreActivityVersionDto,
  ) {
    const stored = await this.prisma.$transaction(async (tx) => {
      await this.authorize(tx, actor);
      const version = await tx.activityVersion.findFirst({
        where: { id: versionId, activityId },
        select: {
          title: true,
          content: true,
          starterCode: true,
          gradingRevision: true,
          testCases: true,
          choiceOptions: true,
          correctOption: true,
        },
      });
      if (!version) throw new NotFoundException('Versão não encontrada.');
      return version;
    });
    const cases = stored.testCases as Case[];
    if (
      !Array.isArray(cases) ||
      cases.some(
        (item) =>
          !item ||
          !Number.isInteger(item.position) ||
          item.position < 1 ||
          typeof item.stdin !== 'string' ||
          typeof item.expectedOutput !== 'string',
      )
    )
      throw new ConflictException('Versão preservada inválida.');
    if (stored.gradingRevision !== null && cases.length === 0)
      throw new ConflictException(
        'Versão preservada não possui casos de correção.',
      );
    cases.sort((a, b) => a.position - b.position);
    if (
      cases.some(
        (item, index) =>
          index > 0 && item.position === cases[index - 1].position,
      )
    )
      throw new ConflictException('Versão preservada inválida.');
    return this.edit(
      actor,
      activityId,
      {
        choiceOptions: stored.choiceOptions.length
          ? stored.choiceOptions
          : undefined,
        correctOption: stored.correctOption ?? undefined,
        title: stored.title,
        content: stored.content,
        starterCode: stored.starterCode,
        testCases: cases.map(({ stdin, expectedOutput }) => ({
          stdin,
          expectedOutput,
        })),
        change: input.change,
        expectedVersion: input.expectedVersion,
      },
      cases,
    );
  }
}
