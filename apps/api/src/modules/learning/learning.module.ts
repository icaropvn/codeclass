import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { LearningService } from './application/learning.service';
import { LearningController } from './presentation/learning.controller';

@Module({
  imports: [DatabaseModule],
  providers: [LearningService],
  controllers: [LearningController],
})
export class LearningModule {}
