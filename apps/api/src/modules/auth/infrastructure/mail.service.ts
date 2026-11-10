import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { readAuthConfig } from '../application/auth-config';

@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly config = readAuthConfig();
  private readonly logger = new Logger(MailService.name);
  private readonly transport = createTransport({
    host: this.config.host,
    port: this.config.port,
    secure: this.config.secure,
    requireTLS: this.config.requireTLS,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    auth:
      this.config.user && this.config.password
        ? { user: this.config.user, pass: this.config.password }
        : undefined,
  });

  async sendPasswordReset(email: string, token: string): Promise<boolean> {
    const link = `${this.config.origin}/#redefinir-senha=${encodeURIComponent(token)}`;
    try {
      await this.transport.sendMail({
        from: this.config.from,
        to: email,
        subject: 'Redefinição de senha - CodeClass',
        text: `Para redefinir sua senha, abra o link: ${link}\n\nO link expira em 30 minutos e pode ser usado uma vez. Se você não solicitou a alteração, ignore este e-mail.`,
      });
      return true;
    } catch {
      this.logger.warn('Falha ao enviar e-mail de recuperação.');
      return false;
    }
  }

  async sendClassroomInvitation(
    email: string,
    token: string,
    classroomName: string,
  ): Promise<boolean> {
    const link = `${this.config.origin}/#convite-turma=${encodeURIComponent(token)}`;
    try {
      const result = await this.transport.sendMail({
        from: this.config.from,
        to: email,
        subject: 'Convite para turma - CodeClass',
        text: `Você foi convidado para a turma ${classroomName}. Para aceitar, acesse: ${link}\n\nEntre ou crie uma conta com este e-mail. O convite expira em sete dias.`,
      });
      return result.accepted.length > 0 && result.rejected.length === 0;
    } catch {
      this.logger.warn('Falha ao enviar convite de turma.');
      return false;
    }
  }

  async sendEmailVerification(email: string, token: string): Promise<boolean> {
    const link = `${this.config.origin}/#confirmar-email=${encodeURIComponent(token)}`;
    try {
      const result = await this.transport.sendMail({
        from: this.config.from,
        to: email,
        subject: 'Confirmação de e-mail - CodeClass',
        text: `Para confirmar seu e-mail, abra o link: ${link}\n\nO link expira em 24 horas e pode ser usado uma vez. Se você não solicitou, ignore este e-mail.`,
      });
      return result.accepted.length > 0 && result.rejected.length === 0;
    } catch {
      this.logger.warn('Falha ao enviar confirmação de e-mail.');
      return false;
    }
  }

  onModuleDestroy() {
    this.transport.close();
  }
}
