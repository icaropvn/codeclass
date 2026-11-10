import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../platform/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PlansModule } from '../plans/plans.module';
import { ClassroomsService } from './application/classrooms.service';
import { ClassroomsController } from './presentation/classrooms.controller';

@Module({
  imports: [DatabaseModule, AuthModule, PlansModule],
  providers: [ClassroomsService],
  controllers: [ClassroomsController],
})
export class ClassroomsModule {}
