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
  providers: [LearningService, ContentEditorService],
  controllers: [LearningController, ContentEditorController],
})
export class LearningModule {}
