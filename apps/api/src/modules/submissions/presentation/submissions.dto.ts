import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, MaxLength } from 'class-validator';

export class RecordSubmissionDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Chave única por aluno e tentativa; reutilize ao repetir a mesma requisição.',
  })
  @IsUUID('4')
  requestKey!: string;

  @ApiProperty({ maxLength: 65536 })
  @IsString()
  @MaxLength(65536)
  sourceCode!: string;
}

export class SubmissionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  requestKey!: string;

  @ApiProperty()
  sourceCode!: string;

  @ApiProperty({
    enum: ['RECORDED'],
    description:
      'Tentativa apenas registrada; não está na fila e não será corrigida automaticamente nesta etapa.',
  })
  status!: 'RECORDED';

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}
