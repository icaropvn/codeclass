import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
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
export class AchievementDto {
  @ApiProperty() key!: string;
  @ApiProperty() awardedAt!: Date;
  @ApiProperty({ required: false }) title?: string;
}
export class AchievementCatalogEntryDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty() earned!: boolean;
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
