import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
const verificationDuration = 24 * 60 * 60 * 1000;
const userFields = { id: true, name: true, email: true } as const;
const profileFields = {
  ...userFields,
  bio: true,
  avatar: true,
  inviteCode: true,
} as const;

@Injectable()
export class AuthService {
  private readonly requireEmailVerification =
    process.env.AUTH_REQUIRE_EMAIL_VERIFICATION !== 'false';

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
      if (!this.requireEmailVerification)
        return {
          ...user,
          verificationEmailSent: false,
          emailVerificationRequired: false,
        };
      const verificationEmailSent = await this.requestEmailVerification(email);
      return { ...user, verificationEmailSent };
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
    if (this.requireEmailVerification && !user.emailVerifiedAt)
      throw new ForbiddenException('Confirme seu e-mail antes de entrar.');
    const token = newToken();
    const canManageContent = await this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<
        Array<{
          authVersion: number;
          passwordHash: string;
          emailVerifiedAt: Date | null;
          contentAdmin: boolean;
        }>
      >`
        SELECT "authVersion", "passwordHash", "emailVerifiedAt", "contentAdmin"
        FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE
      `;
      const current = users[0];
      if (
        !current ||
        (this.requireEmailVerification && !current.emailVerifiedAt) ||
        current.authVersion !== user.authVersion ||
        current.passwordHash !== user.passwordHash
      )
        throw new UnauthorizedException('E-mail ou senha inválidos.');
      await tx.authSession.create({
        data: {
          tokenHash: tokenHash(token),
          userId: user.id,
          authVersion: current.authVersion,
          expiresAt: new Date(Date.now() + sessionDuration),
        },
      });
      return current.contentAdmin;
    });
    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        canManageContent,
      },
    };
  }

  async authenticate(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new UnauthorizedException('Sessão inválida.');
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: tokenHash(token) },
      include: {
        user: {
          select: {
            ...userFields,
            authVersion: true,
            emailVerifiedAt: true,
            contentAdmin: true,
          },
        },
      },
    });
    if (
      !session ||
      !session.user ||
      (this.requireEmailVerification && !session.user.emailVerifiedAt) ||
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
        canManageContent: session.user.contentAdmin,
      },
    };
  }

  async logout(sessionId: string) {
    await this.prisma.authSession.deleteMany({ where: { id: sessionId } });
  }

  async profile(userId: string) {
    const profile = await this.prisma.user.findUnique({
      where: { id: userId },
      select: profileFields,
    });
    if (!profile) throw new UnauthorizedException('Sessão inválida.');
    return profile;
  }

  async updateProfile(
    userId: string,
    profile: { name: string; bio: string; avatar?: string | null },
  ) {
    if (profile.avatar) {
      const base64 = profile.avatar.slice('data:image/jpeg;base64,'.length);
      const bytes = Buffer.from(base64, 'base64');
      if (
        bytes.length < 5 ||
        bytes[0] !== 0xff ||
        bytes[1] !== 0xd8 ||
        bytes[2] !== 0xff ||
        bytes.at(-2) !== 0xff ||
        bytes.at(-1) !== 0xd9 ||
        bytes.toString('base64') !== base64
      )
        throw new BadRequestException('Foto de perfil inválida.');
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        name: profile.name.trim(),
        bio: profile.bio.trim(),
        avatar: profile.avatar,
      },
      select: profileFields,
    });
  }

  async requestEmailVerification(email: string): Promise<boolean> {
    const token = newToken();
    const hash = tokenHash(token);
    const updated = await this.prisma.user.updateMany({
      where: { email, emailVerifiedAt: null },
      data: {
        emailVerificationHash: hash,
        emailVerificationExpiresAt: new Date(Date.now() + verificationDuration),
      },
    });
    if (!updated.count) return true;
    const sent = await this.mail.sendEmailVerification(email, token);
    if (!sent)
      await this.prisma.user.updateMany({
        where: { email, emailVerificationHash: hash, emailVerifiedAt: null },
        data: { emailVerificationHash: null, emailVerificationExpiresAt: null },
      });
    return sent;
  }

  async confirmEmail(token: string) {
    const hash = tokenHash(token);
    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { emailVerificationHash: hash },
        select: { id: true },
      });
      if (!user) throw new BadRequestException('Link inválido ou expirado.');
      const updated = await tx.user.updateMany({
        where: {
          id: user.id,
          emailVerificationHash: hash,
          emailVerificationExpiresAt: { gt: new Date() },
          emailVerifiedAt: null,
        },
        data: {
          emailVerifiedAt: new Date(),
          emailVerificationHash: null,
          emailVerificationExpiresAt: null,
          authVersion: { increment: 1 },
        },
      });
      if (updated.count !== 1)
        throw new BadRequestException('Link inválido ou expirado.');
      await tx.authSession.deleteMany({ where: { userId: user.id } });
    });
  }

  async requestPasswordReset(email: string) {
    const token = newToken();
    const hash = tokenHash(token);
    const updated = await this.prisma.user.updateMany({
      where: { email },
      data: {
        passwordResetHash: hash,
        passwordResetExpiresAt: new Date(Date.now() + resetDuration),
      },
    });
    if (!updated.count) return;
    if (!(await this.mail.sendPasswordReset(email, token))) {
      await this.prisma.user.updateMany({
        where: { email, passwordResetHash: hash },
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
