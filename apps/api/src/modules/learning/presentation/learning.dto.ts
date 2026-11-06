import { ApiProperty } from '@nestjs/swagger';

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
  @ApiProperty({ type: String, nullable: true })
  starterCode!: string | null;
}
