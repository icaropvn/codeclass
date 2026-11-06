import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { MailService } from '../infrastructure/mail.service';
import {
  hashPassword,
  newToken,
  tokenHash,
  verifyPassword,
} from './credentials';

const sessionDuration = 7 * 24 * 60 * 60 * 1000;
const resetDuration = 30 * 60 * 1000;
const userFields = { id: true, name: true, email: true } as const;

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  async register(name: string, email: string, password: string) {
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.prisma.user.create({
        data: { name, email, passwordHash },
        select: userFields,
      });
      return user;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('Não foi possível criar a conta.');
      throw error;
    }
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!(await verifyPassword(password, user?.passwordHash)) || !user)
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    const token = newToken();
    await this.prisma.authSession.create({
      data: {
        tokenHash: tokenHash(token),
        userId: user.id,
        authVersion: user.authVersion,
        expiresAt: new Date(Date.now() + sessionDuration),
      },
    });
    return { token, user: { id: user.id, name: user.name, email: user.email } };
  }

  async authenticate(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new UnauthorizedException('Sessão inválida.');
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: tokenHash(token) },
      include: { user: { select: { ...userFields, authVersion: true } } },
    });
    if (
      !session ||
      session.expiresAt <= new Date() ||
      session.authVersion !== session.user.authVersion
    )
      throw new UnauthorizedException('Sessão inválida.');
    return {
      sessionId: session.id,
      user: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      },
    };
  }

  async logout(sessionId: string) {
    await this.prisma.authSession.deleteMany({ where: { id: sessionId } });
  }

  async requestPasswordReset(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!user) return;
    const token = newToken();
    const hash = tokenHash(token);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetHash: hash,
        passwordResetExpiresAt: new Date(Date.now() + resetDuration),
      },
    });
    if (!(await this.mail.sendPasswordReset(email, token))) {
      await this.prisma.user.updateMany({
        where: { id: user.id, passwordResetHash: hash },
        data: { passwordResetHash: null, passwordResetExpiresAt: null },
      });
    }
  }

  async resetPassword(token: string, password: string) {
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const user = await tx.user.findUnique({
        where: { passwordResetHash: tokenHash(token) },
        select: { id: true },
      });
      if (!user) throw new BadRequestException('Link inválido ou expirado.');
      const updated = await tx.user.updateMany({
        where: {
          id: user.id,
          passwordResetHash: tokenHash(token),
          passwordResetExpiresAt: { gt: now },
        },
        data: {
          passwordHash,
          authVersion: { increment: 1 },
          passwordResetHash: null,
          passwordResetExpiresAt: null,
        },
      });
      if (updated.count !== 1)
        throw new BadRequestException('Link inválido ou expirado.');
      await tx.authSession.deleteMany({ where: { userId: user.id } });
    });
  }
}

export const sessionMaxAge = sessionDuration;
