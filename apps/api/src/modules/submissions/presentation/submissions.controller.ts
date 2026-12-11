import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiTooManyRequestsResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { OriginGuard } from '../../auth/presentation/auth.guards';
import { SessionGuard } from '../../auth/presentation/session.guard';
import type { AuthenticatedRequest } from '../../auth/presentation/session.guard';
import { SubmissionsService } from '../application/submissions.service';
import {
  GradingAdmissionErrorDto,
  RecordSubmissionDto,
  SubmissionDto,
} from './submissions.dto';
import { SubmissionRateGuard } from './submissions.guard';

@ApiTags('submissions')
@Controller('tracks/:trackId/activities/:activityId/submissions')
@UseGuards(OriginGuard, SessionGuard, SubmissionRateGuard)
export class SubmissionsController {
  constructor(
    @Inject(SubmissionsService)
    private readonly submissions: SubmissionsService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Registra uma tentativa sem colocá-la na fila.',
  })
  @ApiCreatedResponse({ type: SubmissionDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  record(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Body() body: RecordSubmissionDto,
  ): Promise<SubmissionDto> {
    return this.submissions.record(
      req.auth.user.id,
      trackId,
      activityId,
      body.requestKey,
      body.sourceCode,
      body.contentVersion,
      body.activeTimeReliable === true,
      body.browserReport,
    );
  }

  @Post(':submissionId/queue')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Coloca uma tentativa do aluno na fila de correção.',
  })
  @ApiCreatedResponse({ type: SubmissionDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  @ApiTooManyRequestsResponse({ type: GradingAdmissionErrorDto })
  @ApiServiceUnavailableResponse({ type: GradingAdmissionErrorDto })
  queue(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Param('submissionId', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<SubmissionDto> {
    return this.submissions.queue(req.auth.user.id, trackId, activityId, id);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Lista as 20 tentativas mais recentes do aluno nesta atividade.',
  })
  @ApiOkResponse({ type: [SubmissionDto] })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  list(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<SubmissionDto[]> {
    return this.submissions.list(req.auth.user.id, trackId, activityId);
  }

  @Get(':submissionId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: SubmissionDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  get(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Param('submissionId', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<SubmissionDto> {
    return this.submissions.get(req.auth.user.id, trackId, activityId, id);
  }
}
