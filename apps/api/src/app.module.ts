import { Module } from '@nestjs/common';
import { LearningModule } from './modules/learning/learning.module';
import { DatabaseModule } from './platform/database/database.module';
import { HealthController } from './platform/health/health.controller';

@Module({
  imports: [DatabaseModule, LearningModule],
  controllers: [HealthController],
})
export class AppModule {}
