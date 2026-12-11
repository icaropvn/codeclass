import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { SubmissionStatus } from '../../../generated/prisma/enums';

export class ProgressSummaryDto {
  @ApiProperty({ type: 'integer' }) xp!: number;
  @ApiProperty({ type: 'integer' }) points!: number;
  @ApiProperty({ type: 'integer' }) level!: number;
  @ApiProperty({ type: 'integer' }) completedActivityCount!: number;
  @ApiProperty({ type: 'integer', nullable: true }) averageActiveTimeMs!:
    number | null;
  @ApiProperty({ type: 'integer' }) timedActivityCount!: number;
}

export class TrackAccuracyDto {
  @ApiProperty({ format: 'uuid' }) trackId!: string;
  @ApiProperty() trackTitle!: string;
  @ApiProperty({ type: 'integer' }) attempts!: number;
  @ApiProperty({ type: 'integer' }) correct!: number;
  @ApiProperty() accuracyPercent!: number;
}

export class TrackCompletionDto {
  @ApiProperty({ format: 'uuid' }) trackId!: string;
  @ApiProperty() trackTitle!: string;
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: 'integer' }) completed!: number;
  @ApiProperty({ type: Number, nullable: true }) completionPercent!:
    number | null;
}

export class StreakDto {
  @ApiProperty({ type: 'integer' }) days!: number;
}

export class StudyStatsDto {
  @ApiProperty({ type: 'integer' }) lessons!: number;
  @ApiProperty({ type: 'integer' }) exercises!: number;
  @ApiProperty({ type: 'integer' }) tracks!: number;
  @ApiProperty({ type: 'integer' }) studyDays!: number;
}

export class ActivityCompletionDto {
  @ApiProperty() completed!: boolean;
  @ApiPropertyOptional() reviewedToday?: boolean;
}

export class HistoryQueryDto {
  @ApiPropertyOptional({ maxLength: 512 })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;
}

export class HistoryEventDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['SUBMISSION', 'COMPLETION'] }) kind!:
    'SUBMISSION' | 'COMPLETION';
  @ApiProperty({ type: String, format: 'date-time' }) occurredAt!: Date;
  @ApiProperty() activityTitle!: string;
  @ApiProperty() trackTitle!: string;
  @ApiProperty({ enum: SubmissionStatus, nullable: true })
  status!: SubmissionStatus | null;
  @ApiPropertyOptional() browserValidated?: boolean;
  @ApiProperty({ type: 'integer', nullable: true }) xp!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) points!: number | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) activityId!:
    string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) trackId!:
    string | null;
}

export class HistoryPageDto {
  @ApiProperty({ type: [HistoryEventDto] }) items!: HistoryEventDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
}
