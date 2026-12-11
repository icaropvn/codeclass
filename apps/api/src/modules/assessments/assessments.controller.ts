import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { OriginGuard } from '../auth/presentation/auth.guards';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/presentation/session.guard';
import { SubmissionRateGuard } from '../submissions/presentation/submissions.guard';
import { AssessmentsService } from './assessments.service';
import { SelectionsService } from './selections.service';
import { ChallengeJourneyDto } from './challenge-journey.dto';
import { ChallengeJourneyService } from './challenge-journey.service';
import {
  AchievementCatalogEntryDto,
  AchievementDto,
  ManagedAssessmentDto,
  AssessmentSummaryDto,
  AssessmentWriteDto,
  RunAnswerDto,
  RunResultDto,
  RunSummaryDto,
  SelectionResultDto,
} from './assessments.dto';
const uuid = new ParseUUIDPipe({ version: '4' });
const actor = (r: AuthenticatedRequest) => ({
  userId: r.auth.user.id,
  sessionId: r.auth.sessionId,
});
@ApiTags('evaluations')
@Controller()
@UseGuards(OriginGuard, SessionGuard)
export class AssessmentsController {
  constructor(
    @Inject(AssessmentsService)
    private readonly assessments: AssessmentsService,
    @Inject(SelectionsService) private readonly selections: SelectionsService,
    @Inject(ChallengeJourneyService)
    private readonly challengeJourney: ChallengeJourneyService,
  ) {}
  @Get('achievements')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [AchievementDto] })
  achievements(@Req() r: AuthenticatedRequest) {
    return this.selections.achievements(r.auth.user.id);
  }
  @Get('achievements/catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [AchievementCatalogEntryDto] })
  achievementCatalog(@Req() r: AuthenticatedRequest) {
    return this.selections.achievementCatalog(r.auth.user.id);
  }
  @Get('challenges/journey')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ChallengeJourneyDto })
  journey(@Req() r: AuthenticatedRequest) {
    return this.challengeJourney.read(r.auth.user.id);
  }
  @Get('assessments')
  @Header('Cache-Control', 'no-store')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [AssessmentSummaryDto] })
  list(@Req() r: AuthenticatedRequest) {
    return this.selections.list(r.auth.user.id);
  }
  @Get('content/assessments')
  @ApiOkResponse({ type: [ManagedAssessmentDto] })
  adminAssessments(@Req() r: AuthenticatedRequest) {
    return this.selections.adminList(actor(r));
  }
  @Post('content/assessments')
  @ApiCreatedResponse({ type: SelectionResultDto })
  createAssessment(
    @Req() r: AuthenticatedRequest,
    @Body() input: AssessmentWriteDto,
  ) {
    return this.selections.write(actor(r), input);
  }
  @Put('content/assessments/:id')
  @ApiOkResponse({ type: SelectionResultDto })
  editAssessment(
    @Req() r: AuthenticatedRequest,
    @Param('id', uuid) id: string,
    @Body() input: AssessmentWriteDto,
  ) {
    return this.selections.write(actor(r), input, id);
  }
  @Post('assessments/:id/runs')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SubmissionRateGuard)
  @ApiCreatedResponse({ type: RunResultDto })
  start(@Req() r: AuthenticatedRequest, @Param('id', uuid) id: string) {
    return this.assessments.start(r.auth.user.id, id);
  }
  @Get('assessment-runs/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: RunResultDto })
  read(@Req() r: AuthenticatedRequest, @Param('id', uuid) id: string) {
    return this.assessments.read(r.auth.user.id, id);
  }
  @Get('assessment-runs')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [RunSummaryDto] })
  runs(@Req() r: AuthenticatedRequest) {
    return this.assessments.listRuns(r.auth.user.id);
  }
  @Put('assessment-runs/:id/items/:itemId')
  @ApiConflictResponse({ description: 'A prova já foi encerrada.' })
  @ApiOkResponse({
    schema: { type: 'object', properties: { saved: { type: 'boolean' } } },
  })
  answer(
    @Req() r: AuthenticatedRequest,
    @Param('id', uuid) id: string,
    @Param('itemId', uuid) itemId: string,
    @Body() input: RunAnswerDto,
  ) {
    return this.assessments.answer(r.auth.user.id, id, itemId, input.answer);
  }
  @Post('assessment-runs/:id/finish')
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: RunResultDto })
  async finish(@Req() r: AuthenticatedRequest, @Param('id', uuid) id: string) {
    await this.assessments.finish(r.auth.user.id, id);
    return this.assessments.read(r.auth.user.id, id);
  }
}
