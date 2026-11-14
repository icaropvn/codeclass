import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PlansService } from './application/plans.service';
import {
  LearningPlansController,
  PlansController,
} from './presentation/plans.controller';
import { ContentAccessService } from './application/content-access.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  providers: [PlansService, ContentAccessService],
  controllers: [PlansController, LearningPlansController],
  exports: [PlansService, ContentAccessService],
})
export class PlansModule {}
