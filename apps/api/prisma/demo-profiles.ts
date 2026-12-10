import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import {
  hashPassword,
  newToken,
} from '../src/modules/auth/application/credentials';
import { awardAchievements } from '../src/modules/assessments/achievements';
import {
  POINTS_PER_ACTIVITY,
  XP_PER_ACTIVITY,
} from '../src/modules/progress/application/rewards';

const profiles = [
  { key: 'pending', label: 'E-mail pendente', name: 'Conta pendente' },
  { key: 'enthusiast', label: 'Aluno Entusiasta', name: 'Lia Entusiasta' },
  { key: 'student', label: 'Aluno Estudante', name: 'Caio Estudante' },
  { key: 'mentor', label: 'Mentor Acadêmico', name: 'Rita Mentora' },
  { key: 'inactive', label: 'Mentor com plano inativo', name: 'Ivo Mentor' },
  { key: 'editor', label: 'Administrador de conteúdo', name: 'Nina Editora' },
  {
    key: 'external',
    label: 'Aluno sem vínculo com turma',
    name: 'Theo Visitante',
  },
] as const;

function fixtureId(index: number) {
  return `de000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

async function provision() {
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.CODECLASS_DEMO !== '1' ||
    process.env.BILLING_MODE !== 'disabled' ||
    !['postgres:', 'postgresql:'].includes(database.protocol) ||
    database.hostname !== '127.0.0.1' ||
    database.pathname !== '/codeclass_demo'
  ) {
    throw new Error('Os perfis requerem o banco local codeclass_demo.');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: database.toString() }),
  });
  try {
    const now = new Date();
    const accounts = await Promise.all(
      profiles.map(async ({ key, label, name }, index) => {
        const password = newToken();
        const email = `${key}@codeclass-demo.test`;
        const data = {
          email,
          passwordHash: await hashPassword(password),
          emailVerifiedAt: key === 'pending' ? null : now,
          academicTestActive: key === 'mentor',
          studentTestActive: key === 'student',
          contentAdmin: key === 'editor',
        };
        return { key, label, password, name, id: fixtureId(index + 1), data };
      }),
    );

    await prisma.$transaction(async (tx) => {
      for (const { id, name, data } of accounts) {
        await tx.user.upsert({
          where: { id },
          create: { id, name, ...data },
          update: data,
        });
      }
      const mentor = fixtureId(4);
      const inactiveMentor = fixtureId(5);
      const enthusiast = fixtureId(2);
      const student = fixtureId(3);

      const activeRoom = fixtureId(101);
      const inactiveRoom = fixtureId(102);
      await tx.classroom.upsert({
        where: { id: activeRoom },
        create: { id: activeRoom, name: 'Laboratório de C', mentorId: mentor },
        update: {},
      });
      await tx.classroom.upsert({
        where: { id: inactiveRoom },
        create: {
          id: inactiveRoom,
          name: 'Oficina de algoritmos',
          mentorId: inactiveMentor,
        },
        update: {},
      });
      await tx.classroomMember.createMany({
        data: [
          { classroomId: activeRoom, userId: enthusiast },
          { classroomId: activeRoom, userId: student },
          { classroomId: activeRoom, userId: inactiveMentor },
          { classroomId: inactiveRoom, userId: mentor },
          { classroomId: inactiveRoom, userId: enthusiast },
        ],
        skipDuplicates: true,
      });

      const theory = await tx.activity.findFirstOrThrow({
        where: { slug: 'primeiro-programa', track: { slug: 'introducao-a-c' } },
        include: { track: { select: { title: true } } },
      });
      const assigned = await tx.activity.findFirstOrThrow({
        where: {
          slug: 'valores-em-ordem-inversa',
          track: { slug: 'memoria-dinamica-em-c' },
        },
      });
      await tx.classroomAssignment.createMany({
        data: [
          { classroomId: activeRoom, activityId: theory.id },
          { classroomId: activeRoom, activityId: assigned.id },
          { classroomId: inactiveRoom, activityId: theory.id },
        ],
        skipDuplicates: true,
      });
      await tx.activityCompletion.createMany({
        data: [student, enthusiast].map((userId) => ({
          userId,
          activityId: theory.id,
          activityTitle: theory.title,
          trackTitle: theory.track.title,
          xp: XP_PER_ACTIVITY,
          points: POINTS_PER_ACTIVITY,
        })),
        skipDuplicates: true,
      });
      await awardAchievements(tx, enthusiast);
      await awardAchievements(tx, student);

      const question = await tx.activity.findFirstOrThrow({
        where: {
          kind: 'MULTIPLE_CHOICE',
          published: true,
          track: { published: true },
        },
        orderBy: [{ track: { position: 'asc' } }, { position: 'asc' }],
      });
      const endsAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      await tx.challenge.upsert({
        where: { id: fixtureId(201) },
        create: {
          id: fixtureId(201),
          title: 'Primeiros passos em C',
          published: true,
          startsAt: now,
          endsAt,
          activities: { create: { activityId: theory.id, position: 1 } },
        },
        update: { endsAt },
      });
      await tx.assessment.upsert({
        where: { id: fixtureId(202) },
        create: {
          id: fixtureId(202),
          title: 'Prova de Fogo de demonstração',
          published: true,
          durationSeconds: 10 * 60,
          items: { create: { activityId: question.id, position: 1 } },
        },
        update: {},
      });
    });

    // The demo server reads this pipe into memory. Never log the credentials.
    process.stdout.write(
      JSON.stringify(
        accounts.map(({ key, label, password, data }) => ({
          key,
          label,
          password,
          email: data.email,
        })),
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

void provision().catch(() => {
  console.error('Falha ao preparar os perfis no banco codeclass_demo.');
  process.exitCode = 1;
});
