import { OperationsController } from '../../platform/health/operations.controller';
import { TracksController } from './presentation/tracks.controller';
import { TracksService } from './application/tracks.service';
import { ChoicesController } from './presentation/choices.controller';
import { ChoicesService } from './application/choices.service';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { LearningService } from './application/learning.service';
import { LearningController } from './presentation/learning.controller';
import { AuthModule } from '../auth/auth.module';
import { ContentEditorService } from './application/content-editor.service';
import { ContentEditorController } from './presentation/content-editor.controller';
import { PlansModule } from '../plans/plans.module';

@Module({
  imports: [DatabaseModule, AuthModule, PlansModule],
  providers: [
    TracksService,
    ChoicesService,
    LearningService,
    ContentEditorService,
  ],
  exports: [ContentEditorService],
  controllers: [
    OperationsController,
    TracksController,
    ChoicesController,
    LearningController,
    ContentEditorController,
  ],
})
export class LearningModule {}
