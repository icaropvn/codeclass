import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

export async function validateTimeZone(
  db: Prisma.TransactionClient,
  timeZone: string,
) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    throw new BadRequestException('Fuso horário inválido.');
  }
  const zones = await db.$queryRaw<Array<{ valid: boolean }>>`
    SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = ${timeZone}) AS valid
  `;
  if (!zones[0]?.valid) throw new BadRequestException('Fuso horário inválido.');
}
