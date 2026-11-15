import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class EditActivityCaseDto {
  @ApiProperty({ maxLength: 65536 })
  @IsString()
  @MaxLength(65536)
  stdin!: string;

  @ApiProperty({ maxLength: 65536 })
  @IsString()
  @MaxLength(65536)
  expectedOutput!: string;
}

export class EditActivityDto {
  @ApiProperty({ type: [String], required: false, minItems: 2, maxItems: 10 })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  @Matches(/\S/, { each: true })
  choiceOptions?: string[];

  @ApiProperty({
    type: 'integer',
    required: false,
    minimum: 0,
    maximum: 9,
    description: 'Índice privado, começando em zero; somente escrita.',
  })
  @ValidateIf((value: EditActivityDto) => value.correctOption !== undefined)
  @IsInt()
  @Min(0)
  @Max(9)
  correctOption?: number;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  title!: string;

  @ApiProperty({ maxLength: 65536 })
  @IsString()
  @Matches(/\S/)
  @MaxLength(65536)
  content!: string;

  @ApiProperty({ type: String, nullable: true, maxLength: 65536 })
  @ValidateIf((value: EditActivityDto) => value.starterCode !== null)
  @IsString()
  @MaxLength(65536)
  starterCode!: string | null;

  @ApiProperty({
    type: [EditActivityCaseDto],
    required: false,
    minItems: 1,
    maxItems: 100,
    description:
      'Substitui os casos privados; omitido para preservá-los. Nunca é retornado pela API.',
  })
  @ValidateIf((value: EditActivityDto) => value.testCases !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => EditActivityCaseDto)
  testCases?: EditActivityCaseDto[];

  @ApiProperty({ enum: ['EDITORIAL', 'RELEVANT'] })
  @IsIn(['EDITORIAL', 'RELEVANT'])
  change!: 'EDITORIAL' | 'RELEVANT';

  @ApiProperty({ pattern: '^[a-f0-9]{64}$' })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedVersion!: string;
}

export class CreateActivityDto extends OmitType(EditActivityDto, [
  'change',
  'expectedVersion',
] as const) {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  trackId!: string;

  @ApiProperty({ maxLength: 100, pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' })
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt()
  @Min(1)
  position!: number;

  @ApiProperty({ enum: ['THEORY', 'CODING', 'MULTIPLE_CHOICE'] })
  @IsIn(['THEORY', 'CODING', 'MULTIPLE_CHOICE'])
  kind!: 'THEORY' | 'CODING' | 'MULTIPLE_CHOICE';
}

export class CreatedContentActivityDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) versionId!: string;
  @ApiProperty({ pattern: '^[a-f0-9]{64}$' }) contentVersion!: string;
}

export class ContentActivityDto {
  @ApiProperty({ type: [String] }) choiceOptions!: string[];
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() content!: string;
  @ApiProperty({ type: String, nullable: true }) starterCode!: string | null;
  @ApiProperty({ enum: ['THEORY', 'CODING', 'MULTIPLE_CHOICE'] }) kind!:
    'THEORY' | 'CODING' | 'MULTIPLE_CHOICE';
  @ApiProperty() published!: boolean;
  @ApiProperty({ pattern: '^[a-f0-9]{64}$' }) contentVersion!: string;
}

export class ContentActivitySummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: 'integer' }) position!: number;
  @ApiProperty({ enum: ['THEORY', 'CODING', 'MULTIPLE_CHOICE'] }) kind!:
    'THEORY' | 'CODING' | 'MULTIPLE_CHOICE';
  @ApiProperty() published!: boolean;
}

export class ContentTrackDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() published!: boolean;
  @ApiProperty({ type: [ContentActivitySummaryDto] })
  activities!: ContentActivitySummaryDto[];
}

export class SetActivityPublicationDto {
  @ApiProperty()
  @IsBoolean()
  published!: boolean;

  @ApiProperty({ description: 'Estado conhecido antes da alteração.' })
  @IsBoolean()
  expectedPublished!: boolean;

  @ApiProperty({ pattern: '^[a-f0-9]{64}$' })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedVersion!: string;
}

export class ActivityPublicationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() published!: boolean;
}

export class ContentVersionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: 'integer' }) number!: number;
  @ApiProperty({ enum: ['BASELINE', 'EDITORIAL', 'RELEVANT'] }) change!:
    'BASELINE' | 'EDITORIAL' | 'RELEVANT';
  @ApiProperty() title!: string;
  @ApiProperty() content!: string;
  @ApiProperty({ type: String, nullable: true }) starterCode!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

export class ContentEditResultDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: 'integer' }) number!: number;
  @ApiProperty({ pattern: '^[a-f0-9]{64}$' }) contentVersion!: string;
}

export class RestoreActivityVersionDto {
  @ApiProperty({ enum: ['EDITORIAL', 'RELEVANT'] })
  @IsIn(['EDITORIAL', 'RELEVANT'])
  change!: 'EDITORIAL' | 'RELEVANT';

  @ApiProperty({ pattern: '^[a-f0-9]{64}$' })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedVersion!: string;
}
