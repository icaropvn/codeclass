import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PlansModule } from '../plans/plans.module';
import { LearningModule } from '../learning/learning.module';
import { AssessmentsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';
import { SelectionsService } from './selections.service';
import { ChallengeJourneyService } from './challenge-journey.service';
import { ChallengeCatalogController } from './challenge-catalog.controller';
@Module({
  imports: [DatabaseModule, AuthModule, PlansModule, LearningModule],
  controllers: [AssessmentsController, ChallengeCatalogController],
  providers: [AssessmentsService, SelectionsService, ChallengeJourneyService],
})
export class AssessmentsModule {}
