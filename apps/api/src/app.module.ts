import { Module } from '@nestjs/common';
import { LearningModule } from './modules/learning/learning.module';
import { DatabaseModule } from './platform/database/database.module';
import { HealthController } from './platform/health/health.controller';
import { AuthModule } from './modules/auth/auth.module';

@Module({
  imports: [DatabaseModule, LearningModule, AuthModule],
  controllers: [HealthController],
})
export class AppModule {}
