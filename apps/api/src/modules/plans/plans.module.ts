import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PlansService } from './application/plans.service';
import { PlansController } from './presentation/plans.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  providers: [PlansService],
  controllers: [PlansController],
  exports: [PlansService],
})
export class PlansModule {}
