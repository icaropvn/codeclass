import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { SubmissionStatus } from '../../../generated/prisma/enums';

export class ClassroomDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  archivedAt!: Date | null;
}

export class CreateClassroomDto {
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  name!: string;
}

export class ArchiveClassroomDto {
  @ApiProperty()
  @IsBoolean()
  archived!: boolean;
}

export class AcceptInvitationDto {
  @ApiProperty({ minLength: 43, maxLength: 43 })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;
}

export class InviteByCodeDto {
  @ApiProperty({ pattern: '^CC-[0-9A-F]{20}$' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(/^CC-[0-9A-F]{20}$/)
  code!: string;
}

export class ClassroomMemberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ type: String, format: 'date-time' }) joinedAt!: Date;
}

export class CreateAssignmentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  activityId!: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsString()
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T23:59:59\.999(?:Z|[+-]\d{2}:\d{2})$/)
  dueAt?: string | null;
}

export class ClassroomAssignmentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() activityTitle!: string;
  @ApiProperty() trackTitle!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) activityId!:
    string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) trackId!:
    string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  dueAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: Date | null;
  @ApiProperty() late!: boolean;
}

export class AttemptQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  cursor?: string;
}

export class ClassroomAttemptDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: SubmissionStatus }) status!: SubmissionStatus;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

export class ClassroomAttemptPageDto {
  @ApiProperty({ type: [ClassroomAttemptDto] }) items!: ClassroomAttemptDto[];
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) nextCursor!:
    string | null;
}

export class ClassroomCollectiveDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() activityTitle!: string;
  @ApiProperty() trackTitle!: string;
  @ApiProperty({ type: 'integer' }) completedCount!: number;
  @ApiProperty({ type: 'integer' }) studentCount!: number;
  @ApiProperty({ type: Number, nullable: true }) completionPercent!:
    number | null;
}

export class ClassroomAccuracyDto {
  @ApiProperty({ type: 'integer' }) studentCount!: number;
  @ApiProperty({ type: Number, nullable: true }) accuracyPercent!:
    number | null;
}

export class ClassroomActivityResultsDto {
  @ApiProperty({ format: 'uuid' }) assignmentId!: string;
  @ApiProperty() activityTitle!: string;
  @ApiProperty() trackTitle!: string;
  @ApiProperty({ type: 'integer' }) studentCount!: number;
  @ApiProperty({ type: 'integer' }) attemptCount!: number;
  @ApiProperty({ type: 'integer' }) acceptedCount!: number;
  @ApiProperty({ type: 'integer' }) wrongAnswerCount!: number;
  @ApiProperty({ type: 'integer' }) compilationErrorCount!: number;
  @ApiProperty({ type: 'integer' }) runtimeErrorCount!: number;
  @ApiProperty({ type: 'integer' }) timeLimitCount!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Percentual de tentativas elegíveis não aceitas; nulo sem resultados.',
  })
  errorRatePercent!: number | null;
  @ApiProperty({
    description:
      'Amostra insuficiente quando há menos de cinco alunos ou dez tentativas elegíveis.',
  })
  insufficientSample!: boolean;
}

export class ClassroomStudentActivityResultsDto extends OmitType(
  ClassroomActivityResultsDto,
  ['studentCount', 'insufficientSample'] as const,
) {
  @ApiProperty({
    description:
      'Amostra insuficiente com menos de dez tentativas elegíveis do aluno.',
  })
  insufficientSample!: boolean;
}

export class ClassroomAssignedXpDto {
  @ApiProperty({
    type: 'integer',
    description: 'Alunos atualmente vinculados.',
  })
  studentCount!: number;
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'XP das atividades atribuídas, incluindo conclusões anteriores à atribuição; nulo quando não há retrato arquivado confiável.',
  })
  assignedActivityXp!: number | null;
}

export class ClassroomStudentAssignedXpDto {
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'XP do aluno nas atividades atribuídas, inclusive conclusões anteriores; nulo sem retrato arquivado confiável.',
  })
  assignedActivityXp!: number | null;
}

export class ClassroomWeeklyCompletionDto {
  @ApiProperty({
    type: String,
    format: 'date',
    description: 'Segunda-feira no fuso solicitado.',
  })
  weekStart!: string;
  @ApiProperty({ type: 'integer' }) completionCount!: number;
}

export class ClassroomWeeklyProgressDto {
  @ApiProperty({
    type: 'integer',
    description: 'Alunos atualmente vinculados.',
  })
  studentCount!: number;
  @ApiProperty({
    type: 'integer',
    description: 'Conclusões anteriores à atribuição.',
  })
  baselineCount!: number;
  @ApiProperty({
    type: [ClassroomWeeklyCompletionDto],
    description: 'Semanas com conclusões posteriores à atribuição.',
  })
  weeks!: ClassroomWeeklyCompletionDto[];
}

export class ClassroomStudentTrackAccuracyDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) trackId!:
    string | null;
  @ApiProperty() trackTitle!: string;
  @ApiProperty({ type: 'integer' }) attempts!: number;
  @ApiProperty({ type: 'integer' }) correct!: number;
  @ApiProperty() accuracyPercent!: number;
}

export class ClassroomStudentActiveTimeDto {
  @ApiProperty({ type: 'integer', nullable: true }) averageActiveTimeMs!:
    number | null;
  @ApiProperty({ type: 'integer' }) timedActivityCount!: number;
}
