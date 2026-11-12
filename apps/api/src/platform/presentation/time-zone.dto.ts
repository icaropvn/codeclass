import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class TimeZoneQueryDto {
  @ApiProperty({ maxLength: 64, description: 'Fuso horário IANA.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  timeZone!: string;
}
