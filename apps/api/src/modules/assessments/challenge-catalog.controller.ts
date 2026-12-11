import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PrismaService } from '../../platform/database/prisma.service';
import { OriginGuard } from '../auth/presentation/auth.guards';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/presentation/session.guard';
import { ContentEditorService } from '../learning/application/content-editor.service';
import { type GeneralMetric, generalLists } from './challenge-catalog';
import {
  loadDailyMissions,
  loadGeneralLists,
} from './editorial-challenge-catalog';

const generalMetrics = [
  'activities',
  'theory',
  'choices',
  'coding',
  'codingTracks',
  'maxTrackCoding',
  'tracksWithThreeCoding',
  'visitedTracks',
  'visitedInitialTracks',
  'finishedTracks',
  'finishedInitialTracks',
] as const satisfies readonly GeneralMetric[];

class TitleDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) title!: string;
}
class DailyDefinitionDto extends TitleDto {
  @ApiProperty() @IsInt() @Min(0) @Max(100) activities!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(100) theory!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(100) choices!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(100) coding!: number;
}
class GeneralListWriteDto extends TitleDto {
  @ApiProperty() @IsString() @MaxLength(500) description!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) medalTitle!: string;
}
class GeneralDefinitionDto extends TitleDto {
  @ApiProperty() @IsString() @MaxLength(36) listKey!: string;
  @ApiProperty({ enum: generalMetrics })
  @IsIn(generalMetrics)
  metric!: GeneralMetric;
  @ApiProperty() @IsInt() @Min(1) @Max(10000) target!: number;
}
class CatalogEntryDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
}
class CatalogListDto extends CatalogEntryDto {
  @ApiProperty({ type: [CatalogEntryDto] }) goals!: CatalogEntryDto[];
}
class EditorialCatalogDto {
  @ApiProperty({ type: [CatalogEntryDto] }) daily!: CatalogEntryDto[];
  @ApiProperty({ type: [CatalogListDto] }) lists!: CatalogListDto[];
}

@ApiTags('challenge catalog')
@Controller('content/challenge-catalog')
@UseGuards(OriginGuard, SessionGuard)
export class ChallengeCatalogController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentEditorService) private readonly editor: ContentEditorService,
  ) {}

  @Get()
  @ApiOkResponse({ type: EditorialCatalogDto })
  list(@Req() req: AuthenticatedRequest) {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, {
        userId: req.auth.user.id,
        sessionId: req.auth.sessionId,
      });
      const [daily, lists] = await Promise.all([
        loadDailyMissions(tx),
        loadGeneralLists(tx),
      ]);
      return {
        daily: daily.map(({ key, title }) => ({ key, title })),
        lists: lists.map(({ key, title, goals }) => ({
          key,
          title,
          goals: goals.map(([goalKey, title]) => ({ key: goalKey, title })),
        })),
      };
    });
  }

  @Post('daily')
  @ApiCreatedResponse()
  createDaily(
    @Req() req: AuthenticatedRequest,
    @Body() input: DailyDefinitionDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, {
        userId: req.auth.user.id,
        sessionId: req.auth.sessionId,
      });
      const specific = input.theory + input.choices + input.coding;
      if ((!input.activities && !specific) || (input.activities && specific))
        throw new BadRequestException(
          'Defina uma meta geral ou metas por tipo de atividade.',
        );
      return tx.dailyMissionDefinition.create({
        data: { ...input, title: input.title.trim() },
      });
    });
  }

  @Post('lists')
  @ApiCreatedResponse()
  createList(
    @Req() req: AuthenticatedRequest,
    @Body() input: GeneralListWriteDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, {
        userId: req.auth.user.id,
        sessionId: req.auth.sessionId,
      });
      return tx.generalChallengeList.create({
        data: {
          title: input.title.trim(),
          description: input.description.trim(),
          medalTitle: input.medalTitle.trim(),
        },
      });
    });
  }

  @Post('goals')
  @ApiCreatedResponse()
  createGoal(
    @Req() req: AuthenticatedRequest,
    @Body() input: GeneralDefinitionDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, {
        userId: req.auth.user.id,
        sessionId: req.auth.sessionId,
      });
      if (!generalLists.some(({ key }) => key === input.listKey)) {
        const list = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
          input.listKey,
        )
          ? await tx.generalChallengeList.findUnique({
              where: { id: input.listKey },
            })
          : null;
        if (!list)
          throw new NotFoundException('Lista de desafios não encontrada.');
        input.listKey = list.id;
      }
      return tx.generalChallengeDefinition.create({
        data: { ...input, title: input.title.trim() },
      });
    });
  }
}
