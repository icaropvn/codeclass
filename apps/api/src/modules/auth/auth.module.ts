import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthService } from './application/auth.service';
import { MailService } from './infrastructure/mail.service';
import { AuthController } from './presentation/auth.controller';
import { AuthRateGuard, OriginGuard } from './presentation/auth.guards';
import {
  OptionalSessionGuard,
  SessionGuard,
} from './presentation/session.guard';

@Module({
  imports: [DatabaseModule],
  providers: [
    AuthService,
    MailService,
    AuthRateGuard,
    OriginGuard,
    SessionGuard,
    OptionalSessionGuard,
  ],
  controllers: [AuthController],
  exports: [
    AuthService,
    MailService,
    OriginGuard,
    SessionGuard,
    OptionalSessionGuard,
  ],
})
export class AuthModule {}
