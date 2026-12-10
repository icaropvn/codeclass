import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
export class SelectionDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) title!: string;
  @ApiProperty({ type: [String], minItems: 1, maxItems: 50 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  activityIds!: string[];
  @ApiProperty() @IsBoolean() published!: boolean;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedRevision?: number;
}
export class AssessmentWriteDto extends SelectionDto {
  @ApiProperty({ minimum: 60, maximum: 10800 })
  @IsInt()
  @Min(60)
  @Max(10800)
  durationSeconds!: number;
}
export class ChallengeWriteDto extends SelectionDto {
  @ApiProperty({ format: 'date-time' })
  @IsDateString({ strict: true })
  startsAt!: string;
  @ApiProperty({ format: 'date-time' })
  @IsDateString({ strict: true })
  endsAt!: string;
}
export class RunAnswerDto {
  @ApiProperty({
    maxLength: 65536,
    description: 'Código C ou índice da alternativa como string.',
  })
  @IsString()
  @MaxLength(65536)
  answer!: string;
}
export class SelectionResultDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() revision!: number;
}
export class AssessmentSummaryDto extends SelectionResultDto {
  @ApiProperty() durationSeconds!: number;
}
export class ManagedAssessmentDto extends AssessmentSummaryDto {
  @ApiProperty() published!: boolean;
  @ApiProperty({ type: [String] }) activityIds!: string[];
}
export class ManagedChallengeDto extends SelectionResultDto {
  @ApiProperty() published!: boolean;
  @ApiProperty() startsAt!: Date;
  @ApiProperty() endsAt!: Date;
  @ApiProperty({ type: [String] }) activityIds!: string[];
}
class ChallengeActivityResultDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) trackId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() completed!: boolean;
}
export class ChallengeResultDto extends SelectionResultDto {
  @ApiProperty() startsAt!: Date;
  @ApiProperty() endsAt!: Date;
  @ApiProperty() completed!: number;
  @ApiProperty({ type: [ChallengeActivityResultDto], required: false })
  activities?: ChallengeActivityResultDto[];
  @ApiProperty({ type: [String] }) activityIds!: string[];
}
export class AchievementDto {
  @ApiProperty() key!: string;
  @ApiProperty() awardedAt!: Date;
}
export class RunItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() activityId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() content!: string;
  @ApiProperty({ enum: ['CODING', 'MULTIPLE_CHOICE'] }) kind!: string;
  @ApiProperty({ type: String, nullable: true }) starterCode!: string | null;
  @ApiProperty({ type: [String] }) choiceOptions!: string[];
  @ApiProperty({ type: String, nullable: true }) answer!: string | null;
  @ApiProperty({
    type: Number,
    required: false,
    description:
      'Índice correto da questão de múltipla escolha após o encerramento.',
  })
  correctOption?: number;
  @ApiProperty({
    enum: ['PENDING', 'CORRECT', 'INCORRECT', 'UNANSWERED', 'UNAVAILABLE'],
    required: false,
  })
  result?: string;
}
export class RunSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() assessmentId!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: Date, nullable: true, required: false })
  finishedAt?: Date | null;
  @ApiProperty({ type: Date, required: false }) expiresAt?: Date;
}
export class RunResultDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({ type: Date, nullable: true }) finishedAt!: Date | null;
  @ApiProperty({ enum: ['ACTIVE', 'GRADING', 'FINISHED', 'ERROR'] })
  status!: string;
  @ApiProperty({ type: Number, nullable: true }) scorePercent!: number | null;
  @ApiProperty({ type: [RunItemDto] }) items!: RunItemDto[];
}
