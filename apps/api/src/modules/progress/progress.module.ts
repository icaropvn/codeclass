import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ProgressService } from './application/progress.service';
import { ProgressController } from './presentation/progress.controller';
import { ProgressHistoryService } from './application/progress-history.service';
import { ActiveTimeRateGuard } from './presentation/active-time.guard';
import { ActiveTimeService } from './application/active-time.service';
import { PlansModule } from '../plans/plans.module';

@Module({
  imports: [DatabaseModule, AuthModule, PlansModule],
  providers: [
    ProgressService,
    ProgressHistoryService,
    ActiveTimeService,
    ActiveTimeRateGuard,
  ],
  controllers: [ProgressController],
})
export class ProgressModule {}
