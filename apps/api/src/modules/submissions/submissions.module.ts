import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../platform/database/database.module';
import { SubmissionsService } from './application/submissions.service';
import { SubmissionsController } from './presentation/submissions.controller';
import { SubmissionRateGuard } from './presentation/submissions.guard';
import { PlansModule } from '../plans/plans.module';

@Module({
  imports: [DatabaseModule, AuthModule, PlansModule],
  providers: [SubmissionsService, SubmissionRateGuard],
  controllers: [SubmissionsController],
})
export class SubmissionsModule {}
