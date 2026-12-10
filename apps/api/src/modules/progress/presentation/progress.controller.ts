import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { OriginGuard } from '../../auth/presentation/auth.guards';
import { SessionGuard } from '../../auth/presentation/session.guard';
import type { AuthenticatedRequest } from '../../auth/presentation/session.guard';
import { ActiveTimeRateGuard } from './active-time.guard';
import { ActiveTimeService } from '../application/active-time.service';
import {
  ActiveTimeEventDto,
  ActiveTimeEventResultDto,
} from './active-time.dto';
import { ProgressService } from '../application/progress.service';
import { ProgressHistoryService } from '../application/progress-history.service';
import { TimeZoneQueryDto } from '../../../platform/presentation/time-zone.dto';
import {
  ActivityCompletionDto,
  HistoryPageDto,
  HistoryQueryDto,
  ProgressSummaryDto,
  TrackAccuracyDto,
  TrackCompletionDto,
  StreakDto,
  StudyStatsDto,
} from './progress.dto';

@ApiTags('progress')
@UseGuards(OriginGuard, SessionGuard)
@Controller()
export class ProgressController {
  constructor(
    @Inject(ProgressService) private readonly progress: ProgressService,
    @Inject(ActiveTimeService) private readonly activeTime: ActiveTimeService,
    @Inject(ProgressHistoryService)
    private readonly history: ProgressHistoryService,
  ) {}

  @Post('tracks/:trackId/activities/:activityId/active-time')
  @UseGuards(ActiveTimeRateGuard)
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: ActiveTimeEventResultDto })
  recordActiveTime(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Body() body: ActiveTimeEventDto,
  ) {
    return this.activeTime.record(
      req.auth.user.id,
      trackId,
      activityId,
      body.sessionId,
      body.sequence,
      body.active,
    );
  }

  @Get('progress')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ProgressSummaryDto })
  @ApiUnauthorizedResponse()
  summary(@Req() req: AuthenticatedRequest): Promise<ProgressSummaryDto> {
    return this.progress.summary(req.auth.user.id);
  }

  @Get('progress/tracks')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [TrackAccuracyDto] })
  @ApiUnauthorizedResponse()
  trackAccuracy(@Req() req: AuthenticatedRequest): Promise<TrackAccuracyDto[]> {
    return this.progress.trackAccuracy(req.auth.user.id);
  }

  @Get('progress/tracks/completion')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [TrackCompletionDto] })
  @ApiUnauthorizedResponse()
  trackCompletion(
    @Req() req: AuthenticatedRequest,
  ): Promise<TrackCompletionDto[]> {
    return this.progress.trackCompletion(req.auth.user.id);
  }

  @Get('progress/streak')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: StreakDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  streak(
    @Req() req: AuthenticatedRequest,
    @Query() query: TimeZoneQueryDto,
  ): Promise<StreakDto> {
    return this.progress.streak(req.auth.user.id, query.timeZone);
  }

  @Get('progress/study-stats')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: StudyStatsDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  studyStats(
    @Req() req: AuthenticatedRequest,
    @Query() query: TimeZoneQueryDto,
  ): Promise<StudyStatsDto> {
    return this.progress.studyStats(req.auth.user.id, query.timeZone);
  }

  @Get('progress/history')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: HistoryPageDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  listHistory(
    @Req() req: AuthenticatedRequest,
    @Query() query: HistoryQueryDto,
  ): Promise<HistoryPageDto> {
    return this.history.list(req.auth.user.id, query.cursor);
  }

  @Get('tracks/:trackId/activities/:activityId/completion')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ActivityCompletionDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  activity(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<ActivityCompletionDto> {
    return this.progress.activity(req.auth.user.id, trackId, activityId);
  }

  @Post('tracks/:trackId/activities/:activityId/completion')
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: ActivityCompletionDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  completeTheory(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<ActivityCompletionDto> {
    return this.progress.completeTheory(req.auth.user.id, trackId, activityId);
  }
}
