import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { LearningService } from './application/learning.service';
import { LearningController } from './presentation/learning.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [DatabaseModule, AuthModule],
  providers: [LearningService],
  controllers: [LearningController],
})
export class LearningModule {}
