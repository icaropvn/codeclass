import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../platform/database/database.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { StripeClient } from './stripe-client';
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [BillingController],
  providers: [
    BillingService,
    { provide: StripeClient, useFactory: () => new StripeClient() },
  ],
})
export class BillingModule {}
