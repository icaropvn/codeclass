import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ProgressService } from './application/progress.service';
import { ProgressController } from './presentation/progress.controller';
import { ProgressHistoryService } from './application/progress-history.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  providers: [ProgressService, ProgressHistoryService],
  controllers: [ProgressController],
})
export class ProgressModule {}
