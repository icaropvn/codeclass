import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsUUID, Max, Min } from 'class-validator';

export class ActiveTimeEventDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID('4') sessionId!: string;
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 1000000 })
  @IsInt()
  @Min(0)
  @Max(1000000)
  sequence!: number;
  @ApiProperty() @IsBoolean() active!: boolean;
}

export class ActiveTimeEventResultDto {
  @ApiProperty() recorded!: boolean;
}
