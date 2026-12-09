import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { SubmissionStatus } from '../../../generated/prisma/enums';
import type { Prisma } from '../../../generated/prisma/client';

export class RecordSubmissionDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Chave única por aluno e tentativa; reutilize ao repetir a mesma requisição.',
  })
  @IsUUID('4')
  requestKey!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  activeTimeReliable?: boolean;

  @ApiProperty({ maxLength: 65536 })
  @IsString()
  @MaxLength(65536)
  sourceCode!: string;

  @ApiProperty({
    pattern: '^[a-f0-9]{64}$',
    description: 'Versão da atividade carregada pelo aluno.',
  })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  contentVersion!: string;
}

export class FeedbackTextDto {
  @ApiProperty({
    description: 'Trecho em Base64 dos bytes da entrada ou saída.',
  })
  base64!: string;

  @ApiProperty({ description: 'Indica que o trecho foi limitado em tamanho.' })
  truncated!: boolean;
}

export class SubmissionFeedbackDto {
  @ApiProperty({ type: FeedbackTextDto })
  input!: FeedbackTextDto;

  @ApiProperty({ type: FeedbackTextDto })
  expected!: FeedbackTextDto;

  @ApiProperty({ type: FeedbackTextDto })
  actual!: FeedbackTextDto;
}

export class SubmissionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  requestKey!: string;

  @ApiProperty()
  sourceCode!: string;

  @ApiProperty({
    enum: SubmissionStatus,
    description: 'Estado da tentativa de correção.',
  })
  status!: SubmissionStatus;

  @ApiProperty({ type: SubmissionFeedbackDto, nullable: true })
  feedback!: Prisma.JsonValue;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class GradingAdmissionErrorDto {
  @ApiPropertyOptional({ enum: ['GRADING_QUEUE_FULL'] })
  code?: 'GRADING_QUEUE_FULL';
}
