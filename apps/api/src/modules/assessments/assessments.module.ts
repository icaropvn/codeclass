import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PlansModule } from '../plans/plans.module';
import { LearningModule } from '../learning/learning.module';
import { AssessmentsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';
import { SelectionsService } from './selections.service';
@Module({
  imports: [DatabaseModule, AuthModule, PlansModule, LearningModule],
  controllers: [AssessmentsController],
  providers: [AssessmentsService, SelectionsService],
})
export class AssessmentsModule {}
