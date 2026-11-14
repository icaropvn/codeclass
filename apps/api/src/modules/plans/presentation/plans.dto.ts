import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';

export class PlanStatusDto {
  @ApiProperty() available!: boolean;
  @ApiProperty() active!: boolean;
}

export class SetPlanStatusDto {
  @ApiProperty() @IsBoolean() active!: boolean;
}

export class LearningPlanDto {
  @ApiProperty() available!: boolean;
  @ApiProperty({ enum: ['ENTUSIASTA', 'ESTUDANTE', 'ACADEMICO'] })
  plan!: 'ENTUSIASTA' | 'ESTUDANTE' | 'ACADEMICO';
}

export class SetLearningPlanDto {
  @ApiProperty({ enum: ['ENTUSIASTA', 'ESTUDANTE', 'ACADEMICO'] })
  @IsIn(['ENTUSIASTA', 'ESTUDANTE', 'ACADEMICO'])
  plan!: 'ENTUSIASTA' | 'ESTUDANTE' | 'ACADEMICO';
}
