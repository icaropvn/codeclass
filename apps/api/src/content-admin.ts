import { PrismaService } from './platform/database/prisma.service';

class OperatorError extends Error {}

async function main() {
  const [action, suppliedEmail, ...extra] = process.argv.slice(2);
  const email = suppliedEmail?.trim().toLowerCase();
  if (!['grant', 'revoke'].includes(action) || !email || extra.length)
    throw new OperatorError('Uso: content:admin -- grant|revoke EMAIL');

  const prisma = new PrismaService();
  try {
    const updated = await prisma.user.updateMany({
      where: {
        email,
        ...(action === 'grant' ? { emailVerifiedAt: { not: null } } : {}),
      },
      data: { contentAdmin: action === 'grant' },
    });
    if (updated.count !== 1)
      throw new OperatorError('Conta não encontrada ou e-mail não confirmado.');
    console.log(
      action === 'grant' ? 'Autorização concedida.' : 'Autorização revogada.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof OperatorError
      ? error.message
      : 'Não foi possível atualizar a autorização.',
  );
  process.exitCode = 1;
});
