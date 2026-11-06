import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthService } from './application/auth.service';
import { MailService } from './infrastructure/mail.service';
import { AuthController } from './presentation/auth.controller';
import { AuthRateGuard, OriginGuard } from './presentation/auth.guards';

@Module({
  imports: [DatabaseModule],
  providers: [AuthService, MailService, AuthRateGuard, OriginGuard],
  controllers: [AuthController],
})
export class AuthModule {}
