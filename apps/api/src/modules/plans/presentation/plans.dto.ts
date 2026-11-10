import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class PlanStatusDto {
  @ApiProperty() available!: boolean;
  @ApiProperty() active!: boolean;
}

export class SetPlanStatusDto {
  @ApiProperty() @IsBoolean() active!: boolean;
}
