import { Module } from '@nestjs/common';
import { LearningModule } from './modules/learning/learning.module';
import { DatabaseModule } from './platform/database/database.module';
import { HealthController } from './platform/health/health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { SubmissionsModule } from './modules/submissions/submissions.module';

@Module({
  imports: [DatabaseModule, LearningModule, AuthModule, SubmissionsModule],
  controllers: [HealthController],
})
export class AppModule {}
