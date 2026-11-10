import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthService } from './application/auth.service';
import { MailService } from './infrastructure/mail.service';
import { AuthController } from './presentation/auth.controller';
import { AuthRateGuard, OriginGuard } from './presentation/auth.guards';
import { SessionGuard } from './presentation/session.guard';

@Module({
  imports: [DatabaseModule],
  providers: [
    AuthService,
    MailService,
    AuthRateGuard,
    OriginGuard,
    SessionGuard,
  ],
  controllers: [AuthController],
  exports: [AuthService, MailService, OriginGuard, SessionGuard],
})
export class AuthModule {}
