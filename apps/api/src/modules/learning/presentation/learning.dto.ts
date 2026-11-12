import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, MaxLength, Min, ValidateIf } from 'class-validator';

export class ActivitySummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  title!: string;
  @ApiProperty({ enum: ['THEORY', 'CODING'] })
  kind!: 'THEORY' | 'CODING';
  @ApiProperty({ type: 'integer' })
  position!: number;
}

export class TrackSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  title!: string;
  @ApiProperty()
  description!: string;
  @ApiProperty({ type: 'integer' })
  activityCount!: number;
}

export class TrackDetailDto extends TrackSummaryDto {
  @ApiProperty({ type: [ActivitySummaryDto] })
  activities!: ActivitySummaryDto[];
}

export class ActivityDetailDto extends ActivitySummaryDto {
  @ApiProperty({ format: 'uuid' })
  trackId!: string;
  @ApiProperty()
  content!: string;
  @ApiProperty({
    pattern: '^[a-f0-9]{64}$',
    description: 'Versão do enunciado, código inicial e revisão de correção.',
  })
  contentVersion!: string;
  @ApiProperty({ type: String, nullable: true })
  starterCode!: string | null;
}

export class DraftDto {
  @ApiProperty({ type: String, nullable: true })
  sourceCode!: string | null;

  @ApiProperty({ type: 'integer', nullable: true, minimum: 1 })
  version!: number | null;
}

export class SaveDraftDto {
  @ApiProperty({ maxLength: 65536 })
  @IsString()
  @MaxLength(65536)
  sourceCode!: string;

  @ApiProperty({ type: 'integer', nullable: true, minimum: 1 })
  @ValidateIf((value: SaveDraftDto) => value.expectedVersion !== null)
  @IsInt()
  @Min(1)
  expectedVersion!: number | null;
}
