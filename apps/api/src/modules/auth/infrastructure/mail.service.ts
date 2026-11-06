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

  onModuleDestroy() {
    this.transport.close();
  }
}
