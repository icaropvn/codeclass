import { BillingModule } from './modules/billing/billing.module';
import { AssessmentsModule } from './modules/assessments/assessments.module';
import { Module } from '@nestjs/common';
import { LearningModule } from './modules/learning/learning.module';
import { DatabaseModule } from './platform/database/database.module';
import { HealthController } from './platform/health/health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { SubmissionsModule } from './modules/submissions/submissions.module';
import { ProgressModule } from './modules/progress/progress.module';
import { PlansModule } from './modules/plans/plans.module';
import { ClassroomsModule } from './modules/classrooms/classrooms.module';

@Module({
  imports: [
    DatabaseModule,
    BillingModule,
    AssessmentsModule,
    LearningModule,
    AuthModule,
    SubmissionsModule,
    ProgressModule,
    PlansModule,
    ClassroomsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
