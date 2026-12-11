import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class ActivitySummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  title!: string;
  @ApiProperty({ enum: ['THEORY', 'CODING', 'MULTIPLE_CHOICE'] })
  kind!: 'THEORY' | 'CODING' | 'MULTIPLE_CHOICE';
  @ApiProperty({ type: 'integer' })
  position!: number;
}

class NextActivityDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
}

export class TrackSummaryDto {
  @ApiProperty() topic!: string;
  @ApiProperty({ enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] })
  difficulty!: string;
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  title!: string;
  @ApiProperty()
  description!: string;
  @ApiProperty({ type: 'integer' })
  activityCount!: number;
  @ApiProperty({ type: NextActivityDto, required: false, nullable: true })
  nextActivity?: NextActivityDto | null;
}

class TrackActivityDto extends ActivitySummaryDto {
  @ApiProperty({ description: 'Conclusão da atividade pela conta da sessão.' })
  completed!: boolean;
}

export class TrackDetailDto extends TrackSummaryDto {
  @ApiProperty()
  hasLockedActivities!: boolean;
  @ApiProperty({ type: [TrackActivityDto] })
  activities!: TrackActivityDto[];
}

export class PublicCodeExampleDto {
  @ApiProperty() stdin!: string;
  @ApiProperty() expectedOutput!: string;
}

export class ActivityDetailDto extends ActivitySummaryDto {
  @ApiProperty({ type: PublicCodeExampleDto, nullable: true })
  publicExample!: PublicCodeExampleDto | null;
  @ApiProperty({ type: [String] }) choiceOptions!: string[];
  @ApiProperty({ format: 'uuid' })
  trackId!: string;
  @ApiProperty()
  content!: string;
  @ApiProperty({
    pattern: '^[a-f0-9]{64}$',
    description: 'Versão do título, enunciado, código inicial e correção.',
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

  @ApiProperty({
    type: String,
    nullable: true,
    pattern: '^[a-f0-9]{64}$',
    description:
      'Versão da atividade informada ao salvar; nula quando desconhecida.',
  })
  contentVersion!: string | null;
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

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    pattern: '^[a-f0-9]{64}$',
    description: 'Versão da atividade aberta durante a edição.',
  })
  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  contentVersion?: string | null;
}
